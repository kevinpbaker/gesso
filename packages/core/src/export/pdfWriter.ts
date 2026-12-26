import type { EncodedImage } from './encodeImages';
import { leftOf, type GlyphTracer } from './glyphOutlines';
import { deflateHere, PdfFile, pdfText, type Deflate } from './pdfFile';
import { number, OPERATORS, PdfFonts } from './pdfFonts';
import { greyColor, rasterItems, shownBox, type RasterCanvasFactory, type RasterPixels } from './rasterItems';
import {
  boxUnder,
  evenScale,
  grown,
  IDENTITY,
  intersect,
  invert,
  multiply,
  PathStep,
  pathRect,
  STEP_NUMBERS,
  transformPath,
  type VectorBounds,
  type VectorClip,
  type VectorColor,
  type VectorGradient,
  type VectorGroupItem,
  type VectorItem,
  type VectorMatrix,
  type VectorPaint,
  type VectorPath,
  type VectorPathItem,
  type VectorScene
} from './VectorScene';
import type { TextGauge } from './VectorContext';

export interface WritePdfOptions {
  /** The document's name, which a viewer shows in its window's title. */
  readonly title?: string;
  /** The language its words are in, as a tag such as `en-GB`, for a screen reader. */
  readonly lang?: string;
  /** Each picture in the drawing, as a file holds it (`encodeImages`, with `pixels`). One without is left out. */
  readonly images?: ReadonlyMap<CanvasImageSource, EncodedImage>;
  /** Traces letters and measures them. Without both, the pages have no text. */
  readonly tracer?: GlyphTracer | null;
  readonly gauge?: TextGauge | null;
  /** What a blur is worked out on; without one, what is blurred is left out. */
  readonly createCanvas?: RasterCanvasFactory;
  readonly deflate?: Deflate;
}

/** A CSS pixel is a 96th of an inch, and PDF's unit is a 72nd. */
const POINTS = 0.75;
/** The most pixels a blur keeps to each of the drawing's: 288 to the inch. */
const DENSITY = 3;

/**
 * Pages as a PDF file: shapes as shapes, and words that can be selected,
 * searched and copied.
 *
 * Each page is a scene, its size in CSS pixels. The file asks nothing of
 * the program that opens it: the fonts in it are made of its own letters
 * (`PdfFonts`), and pictures are inside. What a PDF has no word for, a
 * blur, is drawn as pixels, and nothing round it is.
 */
export function writePdf(pages: readonly VectorScene[], options: WritePdfOptions = {}): Promise<Uint8Array> {
  return new PdfWriter(options).write(pages);
}

/** Where a stream's own coordinates are, and what is in force in it. */
interface Space {
  /** From the item's coordinates to those the stream began in, which a pattern is placed in. */
  readonly matrix: VectorMatrix;
  /** What shows here, in the item's coordinates. */
  readonly seen: VectorBounds;
  /** How far towards grey everything in it is. */
  readonly grey: number;
}

class PdfWriter {
  private readonly file = new PdfFile();
  private readonly fonts: PdfFonts;
  /** One set of resources for every page and group: each entry is written `/Name value`, by what it says. */
  private readonly named = { ExtGState: new Map<string, string>(), Pattern: new Map<string, string>() };
  private readonly objects: string[] = [];
  private readonly pictures = new Map<CanvasImageSource, string | null>();
  private readonly resources = this.file.reserve();

  constructor(private readonly options: WritePdfOptions) {
    const { tracer = null, gauge = null } = options;
    this.fonts = new PdfFonts(this.file, tracer, gauge, pixels => this.pixels(pixels));
  }

  write(pages: readonly VectorScene[]): Promise<Uint8Array> {
    const { file, options } = this;
    const tree = file.reserve();
    const ids = pages.map(page => {
      const { width, height } = page;
      // Down the page in the drawing, and up it in the file.
      const matrix: VectorMatrix = [POINTS, 0, 0, -POINTS, 0, height * POINTS];
      const seen = { left: 0, top: 0, right: width, bottom: height };
      const content = file.addStream(
        '',
        `${matrix.map(number).join(' ')} cm\n${this.items(page.items, { matrix, seen, grey: 0 })}`
      );
      return file.add(
        `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${number(width * POINTS)} ${number(height * POINTS)}]` +
          ` /Resources ${this.resources} 0 R /Contents ${content} 0 R` +
          // Colours are mixed as the screen mixes them.
          ` /Group << /S /Transparency /CS /DeviceRGB >> >>`
      );
    });
    file.set(tree, `<< /Type /Pages /Kids [${ids.map(id => `${id} 0 R`).join(' ')}] /Count ${ids.length} >>`);
    this.fonts.finish();
    const group = (entries: Iterable<string>): string => `<< ${[...entries].join(' ')} >>`;
    file.set(
      this.resources,
      `<< /ProcSet [/PDF /Text /ImageB /ImageC] /Font << ${this.fonts.resources} >>` +
        ` /ExtGState ${group([...this.named.ExtGState].map(([says, name]) => `/${name} ${says}`))}` +
        ` /Pattern ${group([...this.named.Pattern].map(([says, name]) => `/${name} ${says}`))}` +
        ` /XObject ${group(this.objects)} >>`
    );
    const { title, lang } = options;
    const root = file.add(
      `<< /Type /Catalog /Pages ${tree} 0 R` +
        (lang === undefined ? '' : ` /Lang ${pdfText(lang)}`) +
        (title === undefined ? '' : ' /ViewerPreferences << /DisplayDocTitle true >>') +
        ' >>'
    );
    const info = file.add(`<< /Producer (Gesso)${title === undefined ? '' : ` /Title ${pdfText(title)}`} >>`);
    return file.write(root, info, options.deflate ?? deflateHere);
  }

  /** Items in order, the ones under one clip inside one `q` and `Q`, as `writeSvg` groups them. */
  private items(items: readonly VectorItem[], space: Space): string {
    let out = '';
    const open: VectorClip[] = [];
    for (const item of items) {
      if (shownBox(item, space.seen) === null) {
        continue;
      }
      const drawn = this.item(item, space);
      if (drawn === '') {
        continue;
      }
      const chain: VectorClip[] = [];
      for (let clip = item.clip; clip !== null; clip = clip.parent) {
        chain.unshift(clip);
      }
      let shared = 0;
      while (shared < open.length && open[shared] === chain[shared]) {
        shared++;
      }
      out += 'Q\n'.repeat(open.length - shared);
      open.length = shared;
      for (const clip of chain.slice(shared)) {
        out += `q\n${pathData(clip.path)}${clip.rule === 'evenodd' && !clip.rect ? 'W*' : 'W'} n\n`;
        open.push(clip);
      }
      out += `q\n${drawn}Q\n`;
    }
    return out + 'Q\n'.repeat(open.length);
  }

  private item(item: VectorItem, space: Space): string {
    if (item.blur > 0) {
      // A blurred edge has nothing in it finer than a third of its deviation.
      return this.rastered(item, space, Math.min(DENSITY, Math.max(0.5, 3 / item.blur)));
    }
    switch (item.kind) {
      case 'path':
        return this.path(item, space);
      case 'text': {
        const { matrix } = item;
        const inside = { ...space, matrix: multiply(space.matrix, matrix) };
        const show = this.fonts.show(item, leftOf(item));
        return show === ''
          ? ''
          : `${this.state(item.alpha * alphaOf(item.fill), item.blend)}${cm(matrix)}${this.paint('fill', item.fill, inside, invert(matrix), item.bounds)}${show}`;
      }
      case 'image': {
        if (space.grey > 0) {
          // A JPEG's colours cannot be changed where it is, so what it shows is drawn again.
          return this.rastered(item, space, DENSITY);
        }
        const name = this.image(item.source);
        if (name === null) {
          return '';
        }
        // A picture fills the unit square, its top row at the top of it.
        const place: VectorMatrix = [item.width, 0, 0, -item.height, item.x, item.y + item.height];
        return `${this.state(item.alpha, item.blend)}${cm(multiply(item.matrix, place))}/${name} Do\n`;
      }
      case 'group':
        return this.group(item, space);
    }
  }

  // ------------------------------------------------------------------ what each item is

  private path(item: VectorPathItem, space: Space): string {
    if (item.stroke === null) {
      const state = this.state(item.alpha * alphaOf(item.fill!), item.blend);
      return `${state}${this.paint('fill', item.fill!, space, IDENTITY, item.bounds)}${pathData(item.path)}${item.rule === 'evenodd' ? 'f*' : 'f'}\n`;
    }
    const { stroke } = item;
    const scale = evenScale(stroke.matrix);
    // A pen that is not round, under an uneven scale: the path goes back to where it was drawn, and is drawn there.
    const back = scale === null ? invert(stroke.matrix) : null;
    const k = back === null ? (scale ?? 1) : 1;
    const inside = back === null ? space : { ...space, matrix: multiply(space.matrix, stroke.matrix) };
    return [
      this.state(item.alpha * alphaOf(stroke.paint), item.blend),
      back === null ? '' : cm(stroke.matrix),
      this.paint('stroke', stroke.paint, inside, back ?? IDENTITY, item.bounds),
      `${number(stroke.width * k)} w ${CAPS[stroke.cap]} J ${JOINS[stroke.join]} j ${number(Math.max(1, stroke.miterLimit))} M\n`,
      stroke.dash.length === 0
        ? ''
        : `[${stroke.dash.map(length => number(length * k)).join(' ')}] ${number(stroke.dashOffset * k)} d\n`,
      `${pathData(back === null ? item.path : transformPath(item.path, back))}S\n`
    ].join('');
  }

  private group(item: VectorGroupItem, space: Space): string {
    const back = invert(item.matrix);
    if (back === null) {
      return '';
    }
    const { left, top, right, bottom } = space.seen;
    const seen = boxUnder(back, left, top, right - left, bottom - top);
    const grey = 1 - (1 - space.grey) * (1 - item.grayscale);
    const alone =
      item.alpha < 1 ||
      item.blend !== 'normal' ||
      item.mask !== null ||
      item.items.some(inner => inner.blend !== 'normal');
    if (!alone) {
      const inner = this.items(item.items, { matrix: multiply(space.matrix, item.matrix), seen, grey });
      return inner === '' ? '' : cm(item.matrix) + inner;
    }
    const name = this.form(item.items, seen, grey);
    if (name === null) {
      return '';
    }
    const { mask } = item;
    let masked = '';
    if (mask !== null) {
      const box = { left: 0, top: 0, right: mask.width, bottom: mask.height };
      const shape = this.form(mask.items, box, 0);
      if (shape === null) {
        return '';
      }
      const kind = mask.mode === 'alpha' ? 'Alpha' : 'Luminosity';
      masked = this.gs(`<< /SMask << /S /${kind} /G ${this.idOf(shape)} 0 R >> >>`);
    }
    return `${this.state(item.alpha, item.blend)}${cm(item.matrix)}${masked}/${name} Do\n`;
  }

  /** Items drawn apart, as one thing to lay down, by the name it goes by; null where nothing of them shows. */
  private form(items: readonly VectorItem[], seen: VectorBounds, grey: number): string | null {
    let box: VectorBounds | null = null;
    for (const item of items) {
      const shown = shownBox(item, seen);
      if (shown !== null) {
        box =
          box === null
            ? shown
            : {
                left: Math.min(box.left, shown.left),
                top: Math.min(box.top, shown.top),
                right: Math.max(box.right, shown.right),
                bottom: Math.max(box.bottom, shown.bottom)
              };
      }
    }
    const inner = box === null ? '' : this.items(items, { matrix: IDENTITY, seen, grey });
    return box === null || inner === '' ? null : this.formOf(inner, box);
  }

  private formOf(content: string, box: VectorBounds): string {
    return this.object(
      this.file.addStream(
        `/Type /XObject /Subtype /Form /BBox [${[box.left, box.top, box.right, box.bottom].map(number).join(' ')}]` +
          ` /Resources ${this.resources} 0 R /Group << /S /Transparency /I true /CS /DeviceRGB >>`,
        content
      )
    );
  }

  /** What shows of an item, as pixels. */
  private rastered(item: VectorItem, space: Space, density: number): string {
    const shown = shownBox(item, space.seen);
    const { createCanvas } = this.options;
    if (shown === null || createCanvas === undefined) {
      return '';
    }
    // What is just out of sight is in the blur of what is not.
    const reach = item.blur * 3;
    const box = intersect(grown(shown, reach), grown(item.bounds, reach + 1));
    const raster = rasterItems([{ ...item, clip: null, alpha: 1, blend: 'normal' }], box, density, createCanvas);
    if (raster === null) {
      return '';
    }
    const { left, top, right, bottom } = raster.box;
    const name = this.object(this.pixels(raster, space.grey));
    return `${this.state(item.alpha, item.blend)}${cm([right - left, 0, 0, top - bottom, left, bottom])}/${name} Do\n`;
  }

  // ------------------------------------------------------------------ what they name

  /** Sets alpha and blend mode, where they are not what a page begins with. */
  private state(alpha: number, blend: string): string {
    if (alpha === 1 && blend === 'normal') {
      return '';
    }
    const mode = blend.replace(/(?:^|-)([a-z])/g, (_, letter: string) => letter.toUpperCase());
    const opacity = number(Math.max(0, Math.min(1, alpha)));
    return this.gs(`<< /ca ${opacity} /CA ${opacity} /BM /${mode} >>`);
  }

  private gs(says: string): string {
    return `/${this.name('ExtGState', 'E', says)} gs\n`;
  }

  private name(kind: 'ExtGState' | 'Pattern', letter: string, says: string): string {
    const known = this.named[kind];
    let name = known.get(says);
    if (name === undefined) {
      name = `${letter}${known.size + 1}`;
      known.set(says, name);
    }
    return name;
  }

  private object(id: number): string {
    this.objects.push(`/X${id} ${id} 0 R`);
    return `X${id}`;
  }

  private idOf(name: string): string {
    return name.slice(1);
  }

  /**
   * Sets the colour or gradient to fill or stroke with. `back` takes the
   * drawing's coordinates, which a gradient is in, to the ones in force.
   */
  private paint(
    use: 'fill' | 'stroke',
    paint: VectorPaint,
    space: Space,
    back: VectorMatrix | null,
    bounds: VectorBounds
  ): string {
    if (paint.kind === 'color') {
      return `${rgb(paint, space.grey)} ${use === 'fill' ? 'rg' : 'RG'}\n`;
    }
    const inPlace = multiply(back ?? IDENTITY, paint.matrix);
    const matrix = multiply(space.matrix, inPlace);
    const colours = this.shading(paint, 'DeviceRGB', color => rgb(color, space.grey));
    const pattern = this.name(
      'Pattern',
      'P',
      `<< /PatternType 2 /Matrix [${matrix.map(precise).join(' ')}] /Shading ${colours} >>`
    );
    const set = use === 'fill' ? `/Pattern cs /${pattern} scn\n` : `/Pattern CS /${pattern} SCN\n`;
    if (paint.stops.every(({ color }) => color.a === 1)) {
      return set;
    }
    // A shading has no alpha: its stops' go in a mask, a second gradient from black to white.
    const box =
      back === null
        ? bounds
        : boxUnder(back, bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
    const alphas = this.shading(paint, 'DeviceGray', color => number(color.a));
    const veil = this.name(
      'Pattern',
      'P',
      `<< /PatternType 2 /Matrix [${inPlace.map(precise).join(' ')}] /Shading ${alphas} >>`
    );
    const { left, top, right, bottom } = box;
    const mask = this.formOf(
      `/Pattern cs /${veil} scn ${[left, top, right - left, bottom - top].map(number).join(' ')} re f\n`,
      box
    );
    return this.gs(`<< /SMask << /S /Luminosity /G ${this.idOf(mask)} 0 R >> >>`) + set;
  }

  private shading(gradient: VectorGradient, space: string, value: (color: VectorColor) => string): string {
    const stops = gradient.stops.length === 0 ? [{ offset: 0, color: NONE }] : gradient.stops;
    const first = stops[0]!;
    const last = stops.at(-1)!;
    // From 0 to 1, whatever the first and last stops are at.
    const all = [
      ...(first.offset > 0 ? [{ ...first, offset: 0 }] : []),
      ...stops,
      ...(last.offset < 1 || stops.length === 1 ? [{ ...last, offset: 1 }] : [])
    ];
    const pieces: string[] = [];
    const bounds: string[] = [];
    let from = all[0]!;
    for (const to of all.slice(1)) {
      // Two stops in one place are an edge: the second is where the next piece starts.
      if (to.offset - from.offset > 1e-5) {
        if (pieces.length > 0) {
          bounds.push(precise(from.offset));
        }
        pieces.push(`<< /FunctionType 2 /Domain [0 1] /C0 [${value(from.color)}] /C1 [${value(to.color)}] /N 1 >>`);
      }
      from = to;
    }
    const mix =
      pieces.length === 1
        ? pieces[0]!
        : `<< /FunctionType 3 /Domain [0 1] /Functions [${pieces.join(' ')}] /Bounds [${bounds.join(' ')}]` +
          ` /Encode [${pieces.map(() => '0 1').join(' ')}] >>`;
    return (
      `<< /ShadingType ${gradient.kind === 'linear' ? 2 : 3} /ColorSpace /${space}` +
      ` /Coords [${gradient.points.map(precise).join(' ')}] /Function ${mix} /Extend [true true] >>`
    );
  }

  // ------------------------------------------------------------------ pictures

  private image(source: CanvasImageSource): string | null {
    let name = this.pictures.get(source);
    if (name === undefined) {
      const image = this.options.images?.get(source);
      name =
        image === undefined
          ? null
          : this.object(
              image.pixels === undefined
                ? this.file.addEncoded(
                    `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height}` +
                      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /DCTDecode',
                    image.bytes
                  )
                : this.pixels({ data: image.pixels, width: image.width, height: image.height })
            );
      this.pictures.set(source, name);
    }
    return name;
  }

  /** Pixels as a picture: three bytes of colour, and coverage beside them as a grey picture of its own. */
  private pixels({ data, width, height }: RasterPixels, grey = 0): number {
    const colours = new Uint8Array(width * height * 3);
    const alphas = new Uint8Array(width * height);
    let opaque = true;
    for (let i = 0, from = 0, to = 0; i < alphas.length; i++, from += 4) {
      const alpha = data[from + 3]!;
      alphas[i] = alpha;
      opaque &&= alpha === 255;
      const [r, g, b] =
        grey === 0
          ? [data[from]!, data[from + 1]!, data[from + 2]!]
          : greyColor(data[from]!, data[from + 1]!, data[from + 2]!, grey);
      colours[to++] = r;
      colours[to++] = g;
      colours[to++] = b;
    }
    const entries = (space: string): string =>
      `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${space} /BitsPerComponent 8` +
      ` /Interpolate true`;
    const mask = opaque ? null : this.file.addPixels(entries('DeviceGray'), alphas, width, 1);
    return this.file.addPixels(
      `${entries('DeviceRGB')}${mask === null ? '' : ` /SMask ${mask} 0 R`}`,
      colours,
      width,
      3
    );
  }
}

const NONE: VectorColor = { kind: 'color', r: 0, g: 0, b: 0, a: 0 };
const CAPS = { butt: 0, round: 1, square: 2 } as const;
const JOINS = { miter: 0, round: 1, bevel: 2 } as const;

/** A colour's own alpha. A gradient's is in its stops, and goes in a mask. */
const alphaOf = (paint: VectorPaint): number => (paint.kind === 'color' ? paint.a : 1);

function rgb({ r, g, b }: VectorColor, grey: number): string {
  return greyColor(r, g, b, grey)
    .map(value => number(Math.max(0, Math.min(255, value)) / 255))
    .join(' ');
}

function cm(m: VectorMatrix): string {
  return m === IDENTITY ? '' : `${m.map(precise).join(' ')} cm\n`;
}

function pathData(path: VectorPath): string {
  const box = pathRect(path);
  if (box !== null) {
    return `${[box.left, box.top, box.right - box.left, box.bottom - box.top].map(number).join(' ')} re\n`;
  }
  let out = '';
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    const end = i + STEP_NUMBERS[step]!;
    out += step === PathStep.Close ? 'h\n' : `${path.slice(i, end).map(number).join(' ')} ${OPERATORS[step]}\n`;
    i = end;
  }
  return out;
}

/** A matrix's numbers multiply others, so they keep more. */
function precise(value: number): string {
  const text = value.toFixed(6).replace(/\.?0+$/, '');
  return text === '-0' || text === '' ? '0' : text;
}
