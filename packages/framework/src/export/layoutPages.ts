import { groupAt, paginate, stretchOf, type EncodedImage, type VectorItem, type VectorScene } from 'gesso-core/export';

import type { FrameworkChild } from '../ComponentElement';
import { MAX_HEIGHT, settleScene, type ExportOptions, type ExportReport, type SettledScene } from './settleScene';

/** A sheet of paper by name, or its size in CSS pixels, of which there are 96 to the inch. */
export type PageSize = 'A3' | 'A4' | 'A5' | 'Letter' | 'Legal' | { readonly width: number; readonly height: number };

/** A page being laid out: which one it is, from 1, and how many there are. */
export interface PageNumber {
  readonly number: number;
  readonly count: number;
}

export interface PageMargins {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}

export interface PagesOptions extends ExportOptions {
  /** The paper. Default `A4`. `'content'` is one page the size of what is on it. */
  readonly page?: PageSize | 'content';
  /** Turns the paper on its side. */
  readonly landscape?: boolean;
  /** Empty paper round what is drawn, in CSS pixels. Default 48, half an inch; none for `'content'`. */
  readonly margin?: number | PageMargins;
  /** How large everything is drawn: at 0.8 a page has room for a quarter more across. Default 1. */
  readonly scale?: number;
  /** The width things are laid out in, for `page: 'content'`. Default 800. */
  readonly width?: number;
  /** Drawn at the top of every page, inside its margin. */
  readonly header?: (page: PageNumber) => FrameworkChild;
  /** Drawn at the foot of every page, inside its margin. */
  readonly footer?: (page: PageNumber) => FrameworkChild;
  /** What the document is called. */
  readonly title?: string;
}

export interface LaidOutPages extends Omit<ExportReport, 'clipped'> {
  readonly pages: readonly VectorScene[];
  readonly images: ReadonlyMap<CanvasImageSource, EncodedImage>;
}

/** Millimetres and inches, in CSS pixels. */
const MM = 96 / 25.4;
const PAPER = {
  A3: { width: 297 * MM, height: 420 * MM },
  A4: { width: 210 * MM, height: 297 * MM },
  A5: { width: 148 * MM, height: 210 * MM },
  Letter: { width: 816, height: 1056 },
  Legal: { width: 816, height: 1344 }
} as const;

const DEFAULT_MARGIN = 48;

/**
 * Lays a document out and cuts it into pages.
 *
 * Each section starts a page of its own. The header and the footer are
 * laid out for every page, since they are told its number, and take
 * their room from what is between them.
 */
export async function layoutPages(
  document: FrameworkChild | readonly FrameworkChild[],
  options: PagesOptions,
  encode: { readonly pixels?: boolean } = {}
): Promise<LaidOutPages> {
  const {
    page = 'A4',
    landscape = false,
    margin,
    scale = 1,
    width: own,
    header,
    footer,
    title: _,
    ...layout
  } = options;
  const sections = Array.isArray(document) ? (document as readonly FrameworkChild[]) : [document as FrameworkChild];
  const edge = marginsOf(margin ?? (page === 'content' ? 0 : DEFAULT_MARGIN));
  const named = page === 'content' ? null : typeof page === 'string' ? PAPER[page] : page;
  const paper = named !== null && landscape ? { width: named.height, height: named.width } : named;
  const width = (paper === null ? (own ?? 800) : paper.width - edge.left - edge.right) / scale;
  if (!(width > 0)) {
    throw new Error('The margins leave no room on the page.');
  }

  // Paper is white already, and a page's worth of ground is ink nobody asked for.
  const settle = (root: FrameworkChild): Promise<SettledScene> =>
    settleScene(root, { transparent: true, ...layout, width }, encode);
  const every = { number: 1, count: 1 };
  const [bodies, head, foot] = await Promise.all([
    Promise.all(sections.map(settle)),
    header === undefined ? null : settle(header(every)),
    footer === undefined ? null : settle(footer(every))
  ]);
  /** Lays out what goes on every page once it is known how many there are. */
  const cut = async (above: number, below: number) => {
    const room = paper === null ? Infinity : (paper.height - edge.top - edge.bottom) / scale - above - below;
    if (!(room > 0)) {
      throw new Error('The margins, the header and the footer leave no room on the page.');
    }
    const stretches = bodies.flatMap(({ scene }) =>
      (room === Infinity ? [{ top: 0, bottom: scene.height }] : paginate(scene, room)).map(stretch => ({
        scene,
        stretch
      }))
    );
    const count = stretches.length;
    const numbered = (make: typeof header): Promise<(SettledScene | null)[]> =>
      Promise.all(stretches.map(async (_, i) => (make === undefined ? null : settle(make({ number: i + 1, count })))));
    const [heads, feet] = await Promise.all([numbered(header), numbered(footer)]);
    return { above, below, stretches, heads, feet };
  };
  // One page's header can be taller than another's, and the pages are only known once there is room for it.
  // Each time round leaves more room than the last, so it ends, if with an error that there is none.
  let laid = await cut(heightOf(head), heightOf(foot));
  for (;;) {
    const above = Math.max(laid.above, ...laid.heads.map(heightOf));
    const below = Math.max(laid.below, ...laid.feet.map(heightOf));
    if (above === laid.above && below === laid.below) {
      break;
    }
    laid = await cut(above, below);
  }
  const { above, below, stretches, heads, feet } = laid;

  const pages = stretches.map(({ scene, stretch }, i): VectorScene => {
    const bodyHeight = stretch.bottom - stretch.top;
    const height = paper?.height ?? (above + bodyHeight + below) * scale + edge.top + edge.bottom;
    const pageWidth = paper?.width ?? width * scale + edge.left + edge.right;
    const place = (item: VectorItem, top: number): VectorItem =>
      groupAt([item], [scale, 0, 0, scale, edge.left, top], { left: 0, top: 0, right: pageWidth, bottom: height });
    const whole = ({ scene: drawn }: SettledScene): VectorItem => stretchOf(drawn, { top: 0, bottom: drawn.height });
    const items = [place(stretchOf(scene, stretch), edge.top + above * scale)];
    if (heads[i] != null) {
      items.unshift(place(whole(heads[i]), edge.top));
    }
    if (feet[i] != null) {
      items.push(place(whole(feet[i]), height - edge.bottom - heightOf(feet[i]!) * scale));
    }
    return { width: pageWidth, height, items };
  });

  const settled = [...bodies, ...heads, ...feet].filter(one => one !== null);
  const all = (part: 'errors' | 'unloaded' | 'failed'): string[] => [...new Set(settled.flatMap(one => one[part]))];
  return {
    pages,
    images: new Map(settled.flatMap(one => [...one.images])),
    errors: [
      ...all('errors'),
      ...(bodies.some(body => body.clipped)
        ? [
            `The document is taller than ${MAX_HEIGHT.toLocaleString('en')} pixels, and what is below that is not in it. Give it in parts, as a list.`
          ]
        : [])
    ],
    unloaded: all('unloaded'),
    failed: all('failed')
  };
}

const heightOf = (part: SettledScene | null): number => part?.scene.height ?? 0;

function marginsOf(margin: number | PageMargins): Required<PageMargins> {
  if (typeof margin === 'number') {
    return { top: margin, right: margin, bottom: margin, left: margin };
  }
  const { top = DEFAULT_MARGIN, right = DEFAULT_MARGIN, bottom = DEFAULT_MARGIN, left = DEFAULT_MARGIN } = margin;
  return { top, right, bottom, left };
}
