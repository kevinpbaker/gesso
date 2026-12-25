import { splitFamilies } from './cssFont';
import {
  evenScale,
  grown,
  IDENTITY,
  invert,
  movesOnly,
  multiply,
  pathRect,
  PathStep,
  STEP_NUMBERS,
  transformPath,
  type VectorBounds,
  type VectorClip,
  type VectorColor,
  type VectorDrawn,
  type VectorGradient,
  type VectorGroupItem,
  type VectorImageItem,
  type VectorItem,
  type VectorMask,
  type VectorMatrix,
  type VectorPaint,
  type VectorPath,
  type VectorPathItem,
  type VectorScene,
  type VectorTextItem
} from './VectorScene';
import { glyphPaths, leftOf, type GlyphTracer } from './glyphOutlines';
import type { TextGauge } from './VectorContext';

/** A font face the file carries, as a CSS `@font-face` declares one. */
export interface SvgFontFace {
  /** The name text in the file asks for it by, unquoted. */
  readonly family: string;
  readonly src: string;
  readonly weight?: string;
  readonly style?: string;
  readonly stretch?: string;
  readonly unicodeRange?: string;
}

export interface WriteSvgOptions {
  /** What the drawing is, read out by a screen reader and shown by some viewers. */
  readonly title?: string;
  /** Each picture in the drawing as a URL the file can hold, usually `data:`. One without is left out. */
  readonly images?: ReadonlyMap<CanvasImageSource, string>;
  readonly fonts?: readonly SvgFontFace[];
  /** Draws text as shapes, with what traces them and what measures them. Default: text stays text. */
  readonly outlines?: { readonly tracer: GlyphTracer; readonly gauge: TextGauge };
}

/**
 * A scene as an SVG file.
 *
 * Written to be opened by more than a browser: presentation attributes
 * rather than CSS wherever SVG 1.1 has one, colours as `#rrggbb` with an
 * opacity beside them, and no `foreignObject`, which design tools drop.
 */
export function writeSvg(scene: VectorScene, options: WriteSvgOptions = {}): string {
  return new SvgWriter(options).write(scene);
}

class SvgWriter {
  private readonly defs: string[] = [];
  /** What is in `defs` already, by what it says, so a clip or a gradient used by fifty rows is there once. */
  private readonly defined = new Map<string, string>();
  private nextId = 1;

  constructor(private readonly options: WriteSvgOptions) {}

  write(scene: VectorScene): string {
    const width = num(scene.width);
    const height = num(scene.height);
    const body = this.items(scene.items);
    const { title, fonts = [] } = this.options;
    const style = fonts.map(fontFace).join('');
    const defs = `${style === '' ? '' : `<style>${style}</style>`}${this.defs.join('')}`;
    const label = title === undefined ? '' : ' role="img"';
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${label}>` +
      (title === undefined ? '' : `<title>${escapeText(title)}</title>`) +
      (defs === '' ? '' : `<defs>${defs}</defs>`) +
      `${body}</svg>\n`
    );
  }

  /**
   * Items in order, the ones under one clip inside one group. A clip's
   * group stays open while the items after it are under that clip too, so
   * a list of rows in a box is one group and not one each.
   */
  private items(items: readonly VectorItem[]): string {
    let out = '';
    const open: string[] = [];
    for (const item of items) {
      const chain: string[] = [];
      for (let clip = item.clip; clip !== null; clip = clip.parent) {
        chain.unshift(this.clip(clip));
      }
      let shared = 0;
      while (shared < open.length && open[shared] === chain[shared]) {
        shared++;
      }
      out += '</g>'.repeat(open.length - shared);
      open.length = shared;
      for (const id of chain.slice(shared)) {
        out += `<g clip-path="url(#${id})">`;
        open.push(id);
      }
      out += this.effects(item, this.item(item));
    }
    return out + '</g>'.repeat(open.length);
  }

  private item(item: VectorItem): string {
    switch (item.kind) {
      case 'path':
        return this.path(item);
      case 'text':
        return this.text(item);
      case 'image':
        return this.image(item);
      case 'group':
        return this.group(item);
    }
  }

  // ------------------------------------------------------------------ what each item is

  private path(item: VectorPathItem): string {
    const rest = styleOf(item);
    if (item.stroke === null) {
      const fill = this.paint('fill', item.fill!, item.alpha, IDENTITY);
      const rule = item.rule === 'evenodd' && pathRect(item.path) === null ? ' fill-rule="evenodd"' : '';
      return `${shape(item.path)}${fill}${rule}${rest}/>`;
    }
    const { stroke } = item;
    const scale = evenScale(stroke.matrix);
    // A pen that is not round, under an uneven scale: the path goes back to where it was drawn, and the whole is
    // transformed as it was.
    const back = scale === null ? invert(stroke.matrix) : null;
    const k = back === null ? (scale ?? 1) : 1;
    const attributes = [
      ` stroke-width="${num(stroke.width * k)}"`,
      stroke.cap === 'butt' ? '' : ` stroke-linecap="${stroke.cap}"`,
      stroke.join === 'miter' ? '' : ` stroke-linejoin="${stroke.join}"`,
      stroke.join !== 'miter' || stroke.miterLimit === 4 ? '' : ` stroke-miterlimit="${num(stroke.miterLimit)}"`,
      stroke.dash.length === 0 ? '' : ` stroke-dasharray="${stroke.dash.map(length => num(length * k)).join(' ')}"`,
      stroke.dash.length === 0 || stroke.dashOffset === 0 ? '' : ` stroke-dashoffset="${num(stroke.dashOffset * k)}"`
    ].join('');
    const path = back === null ? item.path : transformPath(item.path, back);
    const place = back === null ? '' : ` transform="${matrix(stroke.matrix)}"`;
    const paint = this.paint('stroke', stroke.paint, item.alpha, back ?? IDENTITY);
    return `${shape(path)} fill="none"${paint}${attributes}${place}${rest}/>`;
  }

  private text(item: VectorTextItem): string {
    const { outlines } = this.options;
    // One with a glyph of its own colours stays text: an emoji has no outline.
    const path = outlines === undefined ? null : glyphPaths(item, outlines.tracer, outlines.gauge);
    if (path !== null) {
      return path.length === 0 ? '' : this.path({ ...item, kind: 'path', path, rule: 'nonzero', stroke: null });
    }
    const { style } = item;
    const moved = movesOnly(item.matrix);
    // A right-to-left run is placed by its middle: which end `start` is then depends on whether a program reads
    // `direction`, and some do not.
    const middle = item.rtl || item.align === 'center';
    const x = (middle ? leftOf(item) + item.width / 2 : item.x) + (moved ? item.matrix[4] : 0);
    const y = item.y + (moved ? item.matrix[5] : 0);
    const anchor = middle ? 'middle' : item.align === 'right' ? 'end' : 'start';
    const attributes = [
      ` x="${num(x)}" y="${num(y)}"`,
      ` font-family="${escapeAttribute(fontFamily(style.family))}"`,
      ` font-size="${num(style.size)}"`,
      isNormal(style.weight) ? '' : ` font-weight="${style.weight}"`,
      style.slant === 'normal' ? '' : ` font-style="${style.slant}"`,
      style.smallCaps ? ' font-variant="small-caps"' : '',
      style.stretch === 'normal' ? '' : ` font-stretch="${style.stretch}"`,
      style.letterSpacing === 0 ? '' : ` letter-spacing="${num(style.letterSpacing)}"`,
      style.wordSpacing === 0 ? '' : ` word-spacing="${num(style.wordSpacing)}"`,
      anchor === 'start' ? '' : ` text-anchor="${anchor}"`,
      item.rtl ? ' direction="rtl"' : '',
      style.lang === '' ? '' : ` xml:lang="${escapeAttribute(style.lang)}"`,
      // Runs of spaces are drawn as they are; SVG folds them unless told.
      /^\s|\s\s|\s$|[\t\n]/.test(item.text) ? ' xml:space="preserve"' : '',
      moved ? '' : ` transform="${matrix(item.matrix)}"`
    ].join('');
    const css = [
      style.tabular ? 'font-variant-numeric:tabular-nums' : '',
      style.kerning === 'none' ? 'font-kerning:none' : ''
    ].filter(Boolean);
    const paint = this.paint('fill', item.fill, item.alpha, moved ? IDENTITY : (invert(item.matrix) ?? IDENTITY));
    return `<text${attributes}${paint}${styleOf(item, css)}>${escapeText(item.text)}</text>`;
  }

  private image(item: VectorImageItem): string {
    const href = this.options.images?.get(item.source);
    if (href === undefined) {
      return '';
    }
    const moved = movesOnly(item.matrix);
    const x = item.x + (moved ? item.matrix[4] : 0);
    const y = item.y + (moved ? item.matrix[5] : 0);
    return (
      `<image x="${num(x)}" y="${num(y)}" width="${num(item.width)}" height="${num(item.height)}"` +
      ` preserveAspectRatio="none" href="${escapeAttribute(href)}"` +
      (moved ? '' : ` transform="${matrix(item.matrix)}"`) +
      (item.alpha === 1 ? '' : ` opacity="${num(item.alpha)}"`) +
      `${styleOf(item)}/>`
    );
  }

  private group(item: VectorGroupItem): string {
    const inner = this.items(item.items);
    if (inner === '') {
      return '';
    }
    // What is in a group blends with the rest of the group. Only a fade, a mask or a filter says so by itself.
    const alone = item.items.some(({ blend }) => blend !== 'normal') ? ['isolation:isolate'] : [];
    const attributes = [
      isIdentity(item.matrix) ? '' : ` transform="${matrix(item.matrix)}"`,
      item.alpha === 1 ? '' : ` opacity="${num(item.alpha)}"`,
      item.mask === null ? '' : ` mask="url(#${this.mask(item.mask)})"`,
      styleOf(item, alone)
    ].join('');
    return attributes === '' ? inner : `<g${attributes}>${inner}</g>`;
  }

  /**
   * An item under its blur and greyness, in a group round it: a filter's
   * lengths and region are in the space of what it is on, which is the
   * drawing's here whatever transform the item itself has.
   */
  private effects(item: VectorItem, drawn: string): string {
    const filter =
      drawn === '' ? null : this.filter(item.blur, item.kind === 'group' ? item.grayscale : 0, item.bounds);
    return filter === null ? drawn : `<g filter="url(#${filter})">${drawn}</g>`;
  }

  // ------------------------------------------------------------------ what they name

  /** `fill` or `stroke`, with the opacity its colour and its draw come to. `back` undoes a transform the element has. */
  private paint(attribute: 'fill' | 'stroke', paint: VectorPaint, alpha: number, back: VectorMatrix): string {
    if (paint.kind === 'color') {
      const opacity = num(paint.a * alpha);
      return ` ${attribute}="${hex(paint)}"${opacity === '1' ? '' : ` ${attribute}-opacity="${opacity}"`}`;
    }
    const id = this.gradient(paint, back);
    return ` ${attribute}="url(#${id})"${alpha === 1 ? '' : ` ${attribute}-opacity="${num(alpha)}"`}`;
  }

  private gradient(gradient: VectorGradient, back: VectorMatrix): string {
    const m = back === IDENTITY ? gradient.matrix : multiply(back, gradient.matrix);
    const p = gradient.points.map(num);
    const place = isIdentity(m) ? '' : ` gradientTransform="${matrix(m)}"`;
    const stops = gradient.stops
      .map(({ offset, color }) => {
        const opacity = num(color.a);
        return `<stop offset="${num(offset)}" stop-color="${hex(color)}"${opacity === '1' ? '' : ` stop-opacity="${opacity}"`}/>`;
      })
      .join('');
    if (gradient.kind === 'linear') {
      const [x1, y1, x2, y2] = p;
      return this.define(
        id =>
          `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${place}>${stops}</linearGradient>`
      );
    }
    const [fx, fy, , cx, cy, r] = p;
    return this.define(
      id =>
        `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}"` +
        `${fx === cx && fy === cy ? '' : ` fx="${fx}" fy="${fy}"`}${place}>${stops}</radialGradient>`
    );
  }

  private clip(clip: VectorClip): string {
    const rule = clip.rule === 'evenodd' && !clip.rect ? ' clip-rule="evenodd"' : '';
    return this.define(id => `<clipPath id="${id}">${shape(clip.path)}${rule}/></clipPath>`);
  }

  private mask({ items, mode, width, height }: VectorMask): string {
    const inner = this.items(items);
    const type = mode === 'alpha' ? ' style="mask-type:alpha"' : '';
    return this.define(
      id =>
        `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${num(width)}" height="${num(height)}"${type}>${inner}</mask>`
    );
  }

  private filter(blur: number, grayscale: number, bounds: VectorBounds): string | null {
    const steps = [
      num(blur) === '0' ? '' : `<feGaussianBlur stdDeviation="${num(blur)}"/>`,
      num(grayscale) === '0' ? '' : `<feColorMatrix type="saturate" values="${num(1 - grayscale)}"/>`
    ].join('');
    if (steps === '') {
      return null;
    }
    // Three deviations past the shape, where a blur has faded to nothing. In sRGB, as a canvas blurs; SVG's own
    // default is linear light, which comes out lighter.
    const { left, top, right, bottom } = grown(bounds, blur * 3 + 1);
    const region = `x="${num(left)}" y="${num(top)}" width="${num(right - left)}" height="${num(bottom - top)}"`;
    return this.define(
      id =>
        `<filter id="${id}" filterUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">${steps}</filter>`
    );
  }

  /** The id of a definition, made the first time it is asked for. */
  private define(write: (id: string) => string): string {
    const says = write('');
    const known = this.defined.get(says);
    if (known !== undefined) {
      return known;
    }
    const id = `g${this.nextId++}`;
    this.defined.set(says, id);
    this.defs.push(write(id));
    return id;
  }
}

/** The CSS an item needs beside its attributes: its blend mode, and what no attribute says. */
function styleOf(item: VectorDrawn, css: readonly string[] = []): string {
  const all = item.blend === 'normal' ? css : [...css, `mix-blend-mode:${item.blend}`];
  return all.length === 0 ? '' : ` style="${all.join(';')}"`;
}

/** `<rect>` for a rectangle and `<path>` for the rest, open for attributes. */
function shape(path: VectorPath): string {
  const box = pathRect(path);
  return box === null
    ? `<path d="${pathData(path)}"`
    : `<rect x="${num(box.left)}" y="${num(box.top)}" width="${num(box.right - box.left)}" height="${num(box.bottom - box.top)}"`;
}

const LETTERS = ['M', 'L', 'C', 'Z'] as const;

function pathData(path: VectorPath): string {
  let d = '';
  for (let i = 0; i < path.length;) {
    const step = path[i++]! as PathStep;
    d += LETTERS[step];
    const end = i + STEP_NUMBERS[step]!;
    d += path.slice(i, end).map(num).join(' ');
    i = end;
  }
  return d;
}

function matrix(m: VectorMatrix): string {
  return movesOnly(m) ? `translate(${num(m[4])} ${num(m[5])})` : `matrix(${m.map(fine).join(' ')})`;
}

function isIdentity(m: VectorMatrix): boolean {
  return movesOnly(m) && num(m[4]) === '0' && num(m[5]) === '0';
}

/** A number to a thousandth of a pixel, with nothing it does not need. */
export function num(value: number): string {
  const text = (Math.round(value * 1000) / 1000).toString();
  return text === '-0' ? '0' : text;
}

/** A matrix's numbers multiply others, so they keep more. */
function fine(value: number): string {
  const text = (Math.round(value * 1e6) / 1e6).toString();
  return text === '-0' ? '0' : text;
}

function hex(color: VectorColor): string {
  const pair = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${pair(color.r)}${pair(color.g)}${pair(color.b)}`;
}

function isNormal(weight: string): boolean {
  return weight === 'normal' || weight === '400';
}

/** A family list for an attribute: quoted with the mark the attribute does not use. */
function fontFamily(list: string): string {
  return splitFamilies(list)
    .map(name => (name.startsWith('"') ? `'${name.slice(1, -1).replace(/\\"/g, '"')}'` : name))
    .join(', ');
}

function fontFace(face: SvgFontFace): string {
  return (
    `@font-face{font-family:"${face.family.replace(/["\\<&]/g, '')}";src:url(${face.src})` +
    (face.weight === undefined ? '' : `;font-weight:${face.weight}`) +
    (face.style === undefined ? '' : `;font-style:${face.style}`) +
    (face.stretch === undefined ? '' : `;font-stretch:${face.stretch}`) +
    (face.unicodeRange === undefined ? '' : `;unicode-range:${face.unicodeRange}`) +
    '}'
  );
}

/** Text for an XML file: escaped, and without the characters XML cannot hold at all. */
function escapeText(text: string): string {
  return text
    .replace(/\p{Cc}|[\ufffe\uffff]/gu, control => (/[\t\n\r]/.test(control) ? control : ''))
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttribute(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;');
}
