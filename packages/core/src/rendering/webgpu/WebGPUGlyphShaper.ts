import { graphemeBoundaries } from '../../editing/TextBoundaries';

/**
 * Where each grapheme cluster of a line starts, and how wide it is.
 *
 * Positions come from **prefix widths** — cluster `i` ends at the
 * measured width of the line's first `i + 1` clusters, and starts its
 * own width before that — from the same measurer that produced the
 * line, and the one caret and selection geometry use
 * (`TextGeometry.ts`). Two things follow from that and neither is
 * available from summing per-glyph advances: kerning is honoured,
 * because each prefix is measured in context and holds the kern before
 * its last cluster; and the last cluster's end is exactly the line
 * width layout was sized with, so a centred or right-aligned line ends
 * where the box says it does.
 *
 * A cluster does not start at the width of the text before it: that
 * lacks the kern between the two, so the `o` of `Your` would sit too far
 * right, against the `u`.
 *
 * What it does not do is shape. Clusters are split by grapheme
 * boundary and drawn one at a time, so a font's ligatures do not form:
 * `fi` draws as an f and an i at the positions the ligature would have
 * occupied rather than as one glyph. Combining marks survive, because
 * a base and its marks are one cluster and rasterise together. This is
 * the cost of rasterising with a canvas instead of a shaping engine,
 * and it is the same trade the editing caret already makes.
 *
 * The exception is text drawn right to left. It is always one bidi
 * level, since `placeLines` cuts a line that mixes directions into
 * pieces at one level each (see `VisualRuns.ts`), so its words are
 * drawn in reverse and each word is one cell, rasterised whole in the
 * right-to-left direction: Arabic keeps its joining forms, and a
 * bracket is mirrored. See `shapeWords`.
 */
export interface ShapedCluster {
  text: string;
  /** Offset from the line's left edge, logical pixels. */
  x: number;
  /** Advance width, logical pixels. */
  advance: number;
  /** Whitespace only: it advances the pen and draws nothing. */
  blank: boolean;
}

/** The advance width of a run of text in the line's font. */
export type MeasureRun = (text: string) => number;

/**
 * Entries kept before the cache is cleared wholesale.
 *
 * The same crude cap `CanvasTextMeasurer` uses, for the same reason:
 * an LRU costs more than it saves until profiling says otherwise. One
 * entry is a line's clusters, so a screen of a document is a few
 * hundred entries and a scrolled list re-uses every one of them.
 */
const MAX_CACHE_ENTRIES = 4096;

/**
 * Splits lines into positioned clusters, once per distinct line.
 *
 * Prefix measurement costs one `measureText` per cluster, so a line is
 * measured n times the first time it is seen and never again. The
 * cache is keyed by font and text — not by position, size or colour —
 * so scrolling, moving or recolouring a line costs nothing.
 */
export class GlyphShaper {
  private readonly cache = new Map<string, ShapedCluster[]>();

  get size(): number {
    return this.cache.size;
  }

  /**
   * The clusters of one line, or of one piece of one. `width` is its
   * measured width, used as the last cluster's end so the run closes
   * exactly where layout put it. `rtl` is the direction the text is
   * drawn in, which for a piece is its own and not the paragraph's.
   */
  shape(text: string, font: string, width: number, measure: MeasureRun, rtl = false): readonly ShapedCluster[] {
    if (text.length === 0) {
      return [];
    }
    const key = `${font}\0${rtl ? 'R' : 'L'}\0${text}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const clusters: ShapedCluster[] = rtl ? this.shapeWords(text, measure) : this.shapeClusters(text, width, measure);

    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      this.cache.clear();
    }
    this.cache.set(key, clusters);
    return clusters;
  }

  /**
   * Text at one right-to-left level: one cell per word and per run of
   * blanks, last word first. A cursive word rasterised whole keeps its
   * joining forms. Positions are cumulative measured widths from the
   * left; kerning does not cross a blank, so they are the prefix widths
   * the other path uses, in the other order.
   */
  private shapeWords(text: string, measure: MeasureRun): ShapedCluster[] {
    const tokens: { text: string; blank: boolean }[] = [];
    let start = 0;
    while (start < text.length) {
      const blank = isBlankCode(text.charCodeAt(start));
      let end = start + 1;
      while (end < text.length && isBlankCode(text.charCodeAt(end)) === blank) {
        end++;
      }
      tokens.push({ text: text.slice(start, end), blank });
      start = end;
    }
    const clusters: ShapedCluster[] = [];
    let x = 0;
    for (let k = tokens.length - 1; k >= 0; k--) {
      const advance = measure(tokens[k].text);
      clusters.push({ text: tokens[k].text, x, advance, blank: tokens[k].blank });
      x += advance;
    }
    return clusters;
  }

  /** The common path: one cell per grapheme cluster, ending at its prefix width. */
  private shapeClusters(text: string, width: number, measure: MeasureRun): ShapedCluster[] {
    const boundaries = graphemeBoundaries(text);
    const clusters: ShapedCluster[] = [];
    let previous = 0;
    for (let i = 1; i < boundaries.length; i++) {
      const end = boundaries[i];
      const cluster = text.slice(boundaries[i - 1], end);
      const blank = isBlank(cluster);
      const prefix = measure(text.slice(0, end));
      // A blank draws nothing, so only its end matters. The first cluster has nothing to kern with.
      const x = blank || i === 1 ? previous : prefix - measure(cluster);
      // The final prefix is the whole line, whose width layout already
      // measured; taking it from the argument keeps the run's end and
      // the line box in exact agreement.
      const advanceEnd = i === boundaries.length - 1 ? width : prefix;
      clusters.push({ text: cluster, x, advance: Math.max(0, advanceEnd - x), blank });
      previous = prefix;
    }
    return clusters;
  }

  clear(): void {
    this.cache.clear();
  }
}

/**
 * Whether a cluster is whitespace. Decided once, when the line is
 * shaped, because the frame loop asks it of every cluster it draws and
 * `trim()` would allocate a string per glyph per frame.
 */
function isBlank(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const space = code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
    if (!space && !(code >= 0x2000 && code <= 0x200a) && code !== 0x00a0 && code !== 0x3000) {
      return false;
    }
  }
  return true;
}

function isBlankCode(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x3000 || code === 0xa0;
}
