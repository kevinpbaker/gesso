import { graphemeBoundaries } from '../editing/TextBoundaries';
import { placeGlyphs, type GlyphOutline, type GlyphTracer, type PlacedGlyph } from './glyphOutlines';
import { utf16, type PdfFile } from './pdfFile';
import type { RasterPixels } from './rasterItems';
import { pathBounds, PathStep, STEP_NUMBERS, transformPath, type VectorPath, type VectorTextItem } from './VectorScene';
import type { TextGauge } from './VectorContext';

/** Units to an em, in the glyphs and their widths. */
const EM = 1000;
/** Codes in one font: a byte names each, and 0 is left to mean nothing. */
const MOST_GLYPHS = 255;

interface Glyph {
  readonly code: number;
  readonly width: number;
}

interface Font {
  readonly name: string;
  readonly id: number;
  readonly glyphs: Map<string, Glyph>;
  readonly widths: number[];
  readonly procedures: number[];
  readonly says: string[];
  readonly pictures: string[];
  readonly box: [number, number, number, number];
}

/** One character of a run, and what is drawn with it: `shift` is from its left edge to the outline's. */
interface Letter extends PlacedGlyph {
  readonly outline: GlyphOutline;
  readonly shift: number;
}

interface Drawing {
  readonly says: string;
  readonly box: readonly [number, number, number, number];
}

const NOTHING: GlyphOutline = { path: [], coloured: false };

/**
 * The fonts of a PDF, made of the shapes its text has on the canvas.
 *
 * A canvas can set text in any font the computer has, and hands out the
 * file of none of them, so there is no font file to put in a PDF. A PDF
 * may instead hold a font whose every glyph is a small drawing (Type 3):
 * its shapes are traced from the canvas (`GlyphTracer`), and each says
 * which characters it stands for, so the text can still be selected,
 * searched and copied, in any script.
 */
export class PdfFonts {
  private readonly open = new Map<string, Font>();
  private readonly fonts: Font[] = [];
  /** Each outline as a glyph's drawing, made once however many fonts use it. */
  private readonly drawings = new Map<GlyphOutline, Drawing>();

  constructor(
    private readonly file: PdfFile,
    private readonly tracer: GlyphTracer | null,
    private readonly gauge: TextGauge | null,
    private readonly picture: (pixels: RasterPixels) => number
  ) {}

  /** The entries of a page's `/Font` resources. */
  get resources(): string {
    return this.fonts.map(font => `/${font.name} ${font.id} 0 R`).join(' ');
  }

  /** The operators that show a run, with its baseline along the x axis of what is in force, y downwards. */
  show(item: VectorTextItem, left: number): string {
    const { style } = item;
    const size = style.size;
    if (this.gauge === null || !(size > 0)) {
      return '';
    }
    let out = 'BT\n';
    let font: Font | null = null;
    /** Where the pen is after the glyph before, as the font's own widths have it. */
    let pen = 0;
    let row = '';
    const flush = (): void => {
      if (row !== '') {
        out += `[${row}] TJ\n`;
        row = '';
      }
    };
    for (const placed of this.letters(item, placeGlyphs(item, this.gauge), this.gauge)) {
      const spacing = style.letterSpacing + (/^\s$/.test(placed.text) ? style.wordSpacing : 0);
      const width = Math.max(0, Math.round(((placed.width - spacing) / size) * EM));
      const [next, glyph] = this.glyph(item, placed, width);
      if (next !== font) {
        flush();
        out += `/${next.name} 1 Tf ${number(size)} 0 0 ${number(-size)} ${number(left + placed.x)} ${number(item.y)} Tm\n`;
        font = next;
        pen = placed.x;
      }
      const off = Math.round(((pen - placed.x) / size) * EM);
      if (off !== 0) {
        row += off;
        pen -= (off * size) / EM;
      }
      row += `<${glyph.code.toString(16).padStart(2, '0')}>`;
      pen += (glyph.width * size) / EM;
    }
    flush();
    return `${out}ET\n`;
  }

  /**
   * A run's glyphs, each a character or a cluster of them. A word of a
   * script that joins is one drawing, but its letters are still told
   * apart, or it could only be selected whole and would be read backwards
   * by a program that puts right-to-left text in order itself: the first
   * letter draws the word, and the rest draw nothing in their places.
   */
  private letters(item: VectorTextItem, placed: readonly PlacedGlyph[], gauge: TextGauge): Letter[] {
    return placed.flatMap(({ text, x, width }) => {
      const outline = this.tracer?.outline(text, item.style, item.rtl) ?? NOTHING;
      const at = graphemeBoundaries(text);
      if (at.length <= 2) {
        return [{ text, x, width, outline, shift: 0 }];
      }
      // The gauge has the run's style on it from being placed.
      // Shared out by how wide each letter is alone. Measured in place, a letter's end moves as the next one joins it,
      // and can pass the end of the word.
      const alone = at.slice(1).map((end, i) => gauge.measureText(text.slice(at[i], end)).width);
      const whole = alone.reduce((sum, one) => sum + one, 0) || 1;
      let reached = 0;
      const ends = [0, ...alone.map(one => ((reached += one) / whole) * width)];
      return ends.slice(1).map((end, i): Letter => {
        const start = ends[i]!;
        const from = item.rtl ? width - end : start;
        return {
          text: text.slice(at[i], at[i + 1]),
          x: x + from,
          width: end - start,
          outline: i === 0 ? outline : NOTHING,
          shift: i === 0 ? -from : 0
        };
      });
    });
  }

  private glyph(item: VectorTextItem, { text, outline, shift }: Letter, width: number): [Font, Glyph] {
    const { style } = item;
    const drawing = this.drawing(outline, style.size, shift);
    const key = `${text}\0${width}\0${drawing.says}`;
    const face = `${style.family}\0${style.weight}\0${style.slant}\0${style.stretch}\0${style.smallCaps}`;
    let font = this.open.get(face);
    const known = font?.glyphs.get(key);
    if (font !== undefined && known !== undefined) {
      return [font, known];
    }
    if (font === undefined || font.glyphs.size === MOST_GLYPHS) {
      font = {
        name: `F${this.fonts.length + 1}`,
        id: this.file.reserve(),
        glyphs: new Map(),
        widths: [],
        procedures: [],
        says: [],
        pictures: [],
        // At least an em's usual reach, which is how high a viewer draws a selection.
        box: [0, -250, EM, 900]
      };
      this.fonts.push(font);
      this.open.set(face, font);
    }
    const glyph = { code: font.glyphs.size + 1, width };
    font.glyphs.set(key, glyph);
    font.widths.push(width);
    font.says.push(utf16(text));
    const [x0, y0, x1, y1] = drawing.box;
    font.box[0] = Math.min(font.box[0], x0);
    font.box[1] = Math.min(font.box[1], y0);
    font.box[2] = Math.max(font.box[2], x1);
    font.box[3] = Math.max(font.box[3], y1);
    if (outline.pixels === undefined) {
      font.procedures.push(this.file.addStream('', `${width} 0 ${drawing.box.join(' ')} d1\n${drawing.says}`));
    } else {
      // A glyph with colours of its own, an emoji: a picture of it, in the colours it has.
      const image = this.picture(outline.pixels);
      font.pictures.push(`/G${glyph.code} ${image} 0 R`);
      const { left, top, width: across, height: down } = outline.pixels.placed;
      const k = EM / style.size;
      const place = [across * k, 0, 0, down * k, (left + shift) * k, -(top + down) * k].map(number).join(' ');
      font.procedures.push(this.file.addStream('', `${width} 0 d0\nq ${place} cm /G${glyph.code} Do Q`));
    }
    return [font, glyph];
  }

  private drawing(outline: GlyphOutline, size: number, shift: number): Drawing {
    const known = shift === 0 ? this.drawings.get(outline) : undefined;
    if (known !== undefined) {
      return known;
    }
    // Pixels are told apart by the glyph they are of; an outline by what it says.
    let drawing: Drawing = { says: outline.pixels === undefined ? '' : `picture${size}`, box: [0, 0, 0, 0] };
    if (outline.path.length > 0) {
      const k = EM / size;
      const path = transformPath(outline.path, [k, 0, 0, -k, shift * k, 0]);
      const { left, top, right, bottom } = pathBounds(path);
      drawing = {
        says: `${glyphData(path)}f`,
        box: [Math.floor(left), Math.floor(top), Math.ceil(right), Math.ceil(bottom)]
      };
    }
    if (shift === 0) {
      this.drawings.set(outline, drawing);
    }
    return drawing;
  }

  /** Writes each font, once every run has been shown. */
  finish(): void {
    for (const font of this.fonts) {
      const names = font.widths.map((_, index) => `/g${index + 1}`);
      const procedures = font.procedures.map((id, index) => `${names[index]} ${id} 0 R`).join(' ');
      const unicode = this.file.addStream('', toUnicode(font.says));
      const pictures = font.pictures.length === 0 ? '' : ` /XObject << ${font.pictures.join(' ')} >>`;
      this.file.set(
        font.id,
        `<< /Type /Font /Subtype /Type3 /Name /${font.name} /FontBBox [${font.box.join(' ')}]` +
          ` /FontMatrix [0.001 0 0 0.001 0 0] /FirstChar 1 /LastChar ${font.widths.length}` +
          ` /Widths [${font.widths.join(' ')}] /Encoding << /Type /Encoding /Differences [1 ${names.join(' ')}] >>` +
          ` /CharProcs << ${procedures} >> /Resources << /ProcSet [/PDF /ImageC]${pictures} >>` +
          ` /ToUnicode ${unicode} 0 R >>`
      );
    }
  }
}

/** A glyph's outline in whole units of the em. */
function glyphData(path: VectorPath): string {
  let out = '';
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    const points: number[] = [];
    for (const end = i + STEP_NUMBERS[step]!; i < end; i += 2) {
      points.push(Math.round(path[i]!), Math.round(path[i + 1]!));
    }
    out += step === PathStep.Close ? 'h\n' : `${points.join(' ')} ${OPERATORS[step]}\n`;
  }
  return out;
}

/** Move, line, curve and close, as PDF names them. */
export const OPERATORS = ['m', 'l', 'c', 'h'] as const;

/** Which characters each code stands for, in the form a viewer reads to copy and to search. */
function toUnicode(says: readonly string[]): string {
  const rows = says.map((text, index) => `<${(index + 1).toString(16).padStart(2, '0')}> <${text}>`);
  let out =
    '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n';
  // A hundred at most to a block, by the format's own rule.
  for (let i = 0; i < rows.length; i += 100) {
    const block = rows.slice(i, i + 100);
    out += `${block.length} beginbfchar\n${block.join('\n')}\nendbfchar\n`;
  }
  return `${out}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

/** A number to a ten-thousandth, with nothing it does not need: PDF reads no exponents. */
export function number(value: number): string {
  const text = (Math.round(value * 10000) / 10000).toFixed(4).replace(/\.?0+$/, '');
  return text === '-0' || text === '' ? '0' : text;
}
