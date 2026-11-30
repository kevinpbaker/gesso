/**
 * The Unicode Bidirectional Algorithm (UAX #9), character by character.
 *
 * A line that mixes left-to-right and right-to-left text is drawn in an
 * order that is not the order of its characters: a Latin product name
 * inside a Hebrew sentence reads left to right, the sentence around it
 * right to left, and a number inside Arabic sits where an Arabic reader
 * expects it. Every renderer and every caret question needs the same
 * answer to "which character is where", so it is computed here once:
 * an embedding level for every UTF-16 code unit of a paragraph's text
 * (`resolveLevels`), the line-time rule L1 (`lineLevels`), and the
 * reordering L2 (`reorderRuns`).
 *
 * What is implemented: the explicit embeddings, overrides and isolates
 * (X1 to X10, with the 125-level stack and its overflow counters), the
 * weak types (W1 to W7), bracket pairs (N0, with the canonical
 * equivalents of U+2329 and U+232A), the neutrals (N1, N2), implicit
 * levels (I1, I2), and the line rules L1 and L2. The paragraph level is
 * the node's own direction rather than one found by P2 and P3; an FSI
 * finds its direction by P2 and P3 over its own content, as the rules
 * say.
 *
 * What is left out, and stated: L3 (combining marks are not moved
 * relative to their base; a renderer draws a base and its marks as
 * one cluster anyway) and L4 (mirroring is the canvas's: a bracket in a
 * right-to-left run is drawn by `fillText` with the run's direction,
 * which mirrors it). The Bidi_Class table is built from block ranges
 * and General_Category rather than from `UnicodeData.txt`, because the
 * regular expressions JavaScript has do not expose Bidi_Class: it is
 * exact for every script in the conformance fixtures and for the
 * controls, digits, separators and terminators the rules turn on, and
 * a rare symbol in an unusual block may come out ON where Unicode says
 * L or the other way. Chrome's own answer is the reference; see
 * `textConformance/`.
 */

// The bidi classes, as small integers so a paragraph's classes fit in a typed array.
export const L = 0;
export const R = 1;
export const AL = 2;
export const EN = 3;
export const ES = 4;
export const ET = 5;
export const AN = 6;
export const CS = 7;
export const NSM = 8;
export const BN = 9;
export const B = 10;
export const S = 11;
export const WS = 12;
export const ON = 13;
export const LRE = 14;
export const LRO = 15;
export const RLE = 16;
export const RLO = 17;
export const PDF = 18;
export const LRI = 19;
export const RLI = 20;
export const FSI = 21;
export const PDI = 22;

export type BidiClass = number;

/** The deepest embedding the stack allows (BD2). */
const MAX_DEPTH = 125;

/** How many open brackets N0 tracks before it gives up on a sequence (BD16). */
const MAX_BRACKETS = 63;

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

/** ASCII by table: it is most of most text. */
const ASCII: Uint8Array = (() => {
  const table = new Uint8Array(128).fill(ON);
  for (let c = 0; c <= 8; c++) table[c] = BN;
  table[9] = S;
  table[10] = B;
  table[11] = S;
  table[12] = WS;
  table[13] = B;
  for (let c = 14; c <= 27; c++) table[c] = BN;
  table[28] = B;
  table[29] = B;
  table[30] = B;
  table[31] = S;
  table[32] = WS;
  table[0x23] = ET;
  table[0x24] = ET;
  table[0x25] = ET;
  table[0x2b] = ES;
  table[0x2c] = CS;
  table[0x2d] = ES;
  table[0x2e] = CS;
  table[0x2f] = CS;
  for (let c = 0x30; c <= 0x39; c++) table[c] = EN;
  table[0x3a] = CS;
  for (let c = 0x41; c <= 0x5a; c++) table[c] = L;
  for (let c = 0x61; c <= 0x7a; c++) table[c] = L;
  table[127] = BN;
  return table;
})();

const MARK = /^[\p{Mn}\p{Me}]$/u;
const STRONG_LEFT = /^[\p{L}\p{Mc}\p{Nd}\p{Nl}\p{Co}\p{Cn}]$/u;
const FORMAT = /^[\p{Cf}\p{Cc}]$/u;
const SPACE = /^\p{Zs}$/u;

function inRanges(code: number, ranges: readonly number[]): boolean {
  for (let i = 0; i < ranges.length; i += 2) {
    if (code < ranges[i]) {
      return false;
    }
    if (code <= ranges[i + 1]) {
      return true;
    }
  }
  return false;
}

// Sorted [first, last] pairs.
const EN_RANGES = [
  0x06f0, 0x06f9, 0x2070, 0x2070, 0x2074, 0x2079, 0x2080, 0x2089, 0x2488, 0x249b, 0xff10, 0xff19, 0x1d7ce, 0x1d7ff,
  0x1f100, 0x1f10a, 0x1fbf0, 0x1fbf9
];
const ES_RANGES = [
  0x207a, 0x207b, 0x208a, 0x208b, 0x2212, 0x2212, 0xfb29, 0xfb29, 0xfe62, 0xfe63, 0xff0b, 0xff0b, 0xff0d, 0xff0d
];
const ET_RANGES = [
  0x00a2, 0x00a5, 0x00b0, 0x00b1, 0x058f, 0x058f, 0x0609, 0x060a, 0x066a, 0x066a, 0x09f2, 0x09f3, 0x09fb, 0x09fb,
  0x0af1, 0x0af1, 0x0bf9, 0x0bf9, 0x0e3f, 0x0e3f, 0x17db, 0x17db, 0x2030, 0x2034, 0x20a0, 0x20cf, 0x212e, 0x212e,
  0x2213, 0x2213, 0xa838, 0xa839, 0xfe5f, 0xfe5f, 0xfe69, 0xfe6a, 0xff03, 0xff05, 0xffe0, 0xffe1, 0xffe5, 0xffe6
];
const CS_RANGES = [
  0x00a0, 0x00a0, 0x060c, 0x060c, 0x202f, 0x202f, 0x2044, 0x2044, 0xfe50, 0xfe50, 0xfe52, 0xfe52, 0xfe55, 0xfe55,
  0xff0c, 0xff0c, 0xff0e, 0xff0f, 0xff1a, 0xff1a
];
const AN_RANGES = [
  0x0600, 0x0605, 0x0660, 0x0669, 0x066b, 0x066c, 0x06dd, 0x06dd, 0x0890, 0x0891, 0x08e2, 0x08e2, 0x10d30, 0x10d39,
  0x10e60, 0x10e7e
];
const BN_RANGES = [
  0x00ad, 0x00ad, 0x180e, 0x180e, 0x200b, 0x200d, 0x2060, 0x2065, 0x206a, 0x206f, 0xfeff, 0xfeff, 0x1bca0, 0x1bca3,
  0xe0001, 0xe0001, 0xe0020, 0xe007f
];
const WS_RANGES = [0x1680, 0x1680, 0x2000, 0x200a, 0x2028, 0x2028, 0x205f, 0x205f, 0x3000, 0x3000];
/** Symbols inside a right-to-left block that are neutral. */
const RTL_BLOCK_NEUTRAL = [
  0x0606, 0x0607, 0x060e, 0x060f, 0x06de, 0x06de, 0x06e9, 0x06e9, 0x07f6, 0x07f9, 0xfd3e, 0xfd3f
];
/** Blocks whose letters, and unassigned code points, are Arabic letters (AL). */
const AL_BLOCKS = [
  0x0600, 0x07bf, 0x0860, 0x08ff, 0xfb50, 0xfdcf, 0xfdf0, 0xfdff, 0xfe70, 0xfeff, 0x10d00, 0x10d3f, 0x10ec0, 0x10eff,
  0x10f30, 0x10f6f, 0x1ec70, 0x1ecbf, 0x1ed00, 0x1ed4f, 0x1ee00, 0x1eeff
];
/** Blocks whose letters, and unassigned code points, are right-to-left (R). */
const R_BLOCKS = [0x0590, 0x05ff, 0x07c0, 0x085f, 0xfb1d, 0xfb4f, 0x10800, 0x10fff, 0x1e800, 0x1efff];

/**
 * The Basic Multilingual Plane's classes, filled in as they are first
 * asked for (255 until then): a paragraph of Hebrew or Cyrillic is
 * classified by table after its first few characters, not by regular
 * expression per character.
 */
const BMP = new Uint8Array(0x10000).fill(255);

/** The Bidi_Class of a code point. */
export function bidiClassOf(code: number): BidiClass {
  if (code < 0x10000) {
    const known = BMP[code];
    if (known !== 255) {
      return known;
    }
    const kind = classify(code);
    BMP[code] = kind;
    return kind;
  }
  return classify(code);
}

function classify(code: number): BidiClass {
  if (code < 0x80) {
    return ASCII[code];
  }
  if (code <= 0xff) {
    if (code <= 0x9f) {
      return code === 0x85 ? B : BN;
    }
    if (code === 0xaa || code === 0xb5 || code === 0xba || (code >= 0xc0 && code !== 0xd7 && code !== 0xf7)) {
      return L;
    }
    if (code === 0xa0) return CS;
    if (code === 0xad) return BN;
    if ((code >= 0xa2 && code <= 0xa5) || code === 0xb0 || code === 0xb1) return ET;
    if (code === 0xb2 || code === 0xb3 || code === 0xb9) return EN;
    return ON;
  }
  switch (code) {
    case 0x200e:
      return L;
    case 0x200f:
      return R;
    case 0x061c:
      return AL;
    case 0x202a:
      return LRE;
    case 0x202b:
      return RLE;
    case 0x202c:
      return PDF;
    case 0x202d:
      return LRO;
    case 0x202e:
      return RLO;
    case 0x2066:
      return LRI;
    case 0x2067:
      return RLI;
    case 0x2068:
      return FSI;
    case 0x2069:
      return PDI;
    case 0x2029:
      return B;
  }
  if (inRanges(code, AN_RANGES)) return AN;
  if (inRanges(code, EN_RANGES)) return EN;
  if (inRanges(code, ES_RANGES)) return ES;
  if (inRanges(code, ET_RANGES)) return ET;
  if (inRanges(code, CS_RANGES)) return CS;
  if (inRanges(code, BN_RANGES)) return BN;
  if (inRanges(code, WS_RANGES)) return WS;
  const character = String.fromCodePoint(code);
  const al = inRanges(code, AL_BLOCKS);
  if (al || inRanges(code, R_BLOCKS)) {
    if (MARK.test(character)) return NSM;
    if (inRanges(code, RTL_BLOCK_NEUTRAL)) return ON;
    return al ? AL : R;
  }
  if (MARK.test(character)) return NSM;
  if (STRONG_LEFT.test(character)) return L;
  if (FORMAT.test(character)) return BN;
  if (SPACE.test(character)) return WS;
  return ON;
}

/**
 * The class of every UTF-16 code unit of `text`. A surrogate pair's
 * class is on its first unit; the second is BN, so it is removed with
 * the controls and takes its partner's level.
 */
export function bidiClasses(text: string): Uint8Array {
  const classes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      classes[i] = ASCII[code];
      continue;
    }
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        classes[i] = bidiClassOf(((code - 0xd800) << 10) + (low - 0xdc00) + 0x10000);
        classes[i + 1] = BN;
        i++;
        continue;
      }
    }
    classes[i] = bidiClassOf(code);
  }
  return classes;
}

/**
 * Every character that can put text right to left in a left-to-right
 * paragraph: the right-to-left blocks (Hebrew to Arabic Extended,
 * the presentation forms, the supplementary right-to-left planes'
 * blocks) and the controls RLE, RLO, RLI and FSI. A superset of
 * classes R, AL and AN, so a text it does not match is all at level 0.
 */
const RIGHT_TO_LEFT =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u202B\u202E\u2067\u2068]|\uD802[\uDC00-\uDFFF]|\uD803[\uDC00-\uDFFF]|\uD83A[\uDC00-\uDFFF]|\uD83B[\uDC00-\uDFFF]/;

/**
 * Whether anything in `text` can be drawn right to left in a
 * left-to-right paragraph. One regular expression over the text, so a
 * paragraph with nothing right to left in it, which is most of them,
 * never has its characters classified at all.
 */
export function mayHaveRightToLeft(text: string): boolean {
  return RIGHT_TO_LEFT.test(text);
}

// ---------------------------------------------------------------------------
// Brackets (BD14 to BD16)
// ---------------------------------------------------------------------------

/** Opening bracket to closing bracket, and back. */
const OPENING = new Map<number, number>();
const CLOSING = new Map<number, number>();
(() => {
  const pairs: [number, number][] = [
    [0x28, 0x29],
    [0x5b, 0x5d],
    [0x7b, 0x7d],
    [0x0f3a, 0x0f3b],
    [0x0f3c, 0x0f3d],
    [0x169b, 0x169c],
    [0x2045, 0x2046],
    [0x207d, 0x207e],
    [0x208d, 0x208e],
    [0x2308, 0x2309],
    [0x230a, 0x230b],
    [0x2329, 0x232a],
    [0x27c5, 0x27c6],
    [0x29fc, 0x29fd],
    [0xff08, 0xff09],
    [0xff3b, 0xff3d],
    [0xff5b, 0xff5d],
    [0xff5f, 0xff60],
    [0xff62, 0xff63]
  ];
  const consecutive: [number, number][] = [
    [0x2768, 0x2775],
    [0x27e6, 0x27ef],
    [0x2983, 0x2998],
    [0x29d8, 0x29db],
    [0x2e22, 0x2e29],
    [0x2e55, 0x2e5c],
    [0x3008, 0x3011],
    [0x3014, 0x301b],
    [0xfe59, 0xfe5e]
  ];
  for (const [first, last] of consecutive) {
    for (let code = first; code < last; code += 2) {
      pairs.push([code, code + 1]);
    }
  }
  for (const [open, close] of pairs) {
    OPENING.set(open, close);
    CLOSING.set(close, open);
  }
})();

/** U+2329 and U+232A are canonically U+3008 and U+3009, and pair with them. */
function canonicalBracket(code: number): number {
  return code === 0x2329 ? 0x3008 : code === 0x232a ? 0x3009 : code;
}

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

/**
 * The embedding level of every UTF-16 code unit of `text`, for a
 * paragraph of base level `rtl ? 1 : 0`.
 *
 * Each stretch between paragraph separators (`\n` and the rest of class
 * B) is resolved as a paragraph of its own, as UAX #9 says. `ignored`
 * marks characters that are in the text but not drawn (a hidden run);
 * they are treated as BN, removed by X9, so text either side of them
 * resolves as if they were not there.
 *
 * A removed character (an explicit control, a BN, an ignored one) is
 * given the level of the character before it, or the paragraph's: it
 * has no glyph, and keeping it with its neighbour keeps a surrogate
 * pair's second half with its first.
 */
export function resolveLevels(
  text: string,
  rtl: boolean,
  classes: Uint8Array = bidiClasses(text),
  ignored?: (offset: number) => boolean
): Uint8Array {
  const levels = new Uint8Array(text.length);
  const paragraph = rtl ? 1 : 0;
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || classes[i] === B) {
      if (ignored === undefined && i > start) {
        // A paragraph's levels depend on its text and direction alone,
        // so a keystroke in a long document resolves the one paragraph
        // it changed and looks the rest up.
        const key = (rtl ? 'R' : 'L') + text.slice(start, i);
        const known = remembered.get(key);
        if (known === undefined) {
          resolveParagraph(classes, text, start, i, paragraph, levels, undefined);
          remember(key, levels.slice(start, i));
        } else {
          levels.set(known, start);
        }
      } else {
        resolveParagraph(classes, text, start, i, paragraph, levels, ignored);
      }
      if (i < text.length) {
        levels[i] = paragraph;
      }
      start = i + 1;
    }
  }
  return levels;
}

/**
 * Paragraphs' levels by direction and text, cleared wholesale at a cap
 * of code units: the same crude bound the glyph shaper's cache uses,
 * since an LRU costs more than it saves until profiling says otherwise.
 */
const remembered = new Map<string, Uint8Array>();
let rememberedUnits = 0;
const REMEMBERED_UNITS = 1 << 20;

function remember(key: string, levels: Uint8Array): void {
  if (rememberedUnits + key.length > REMEMBERED_UNITS) {
    remembered.clear();
    rememberedUnits = 0;
  }
  remembered.set(key, levels);
  rememberedUnits += key.length;
}

function isRemoved(kind: number): boolean {
  return kind === BN || (kind >= LRE && kind <= PDF);
}

function isIsolateInitiator(kind: number): boolean {
  return kind === LRI || kind === RLI || kind === FSI;
}

/** NI: the neutral and isolate classes N1 and N2 resolve. */
function isNeutralOrIsolate(kind: number): boolean {
  return kind === B || kind === S || kind === WS || kind === ON || (kind >= LRI && kind <= PDI);
}

/** P2 and P3 over `[from, to)`, skipping isolates: whether the first strong character is right to left. */
function firstStrongIsRtl(types: Uint8Array, from: number, to: number, matching: Int32Array): boolean {
  for (let i = from; i < to; i++) {
    const kind = types[i];
    if (kind === L) return false;
    if (kind === R || kind === AL) return true;
    if (isIsolateInitiator(kind)) {
      const end = matching[i];
      if (end < 0) {
        return false;
      }
      i = end;
    }
  }
  return false;
}

function resolveParagraph(
  allClasses: Uint8Array,
  text: string,
  start: number,
  end: number,
  paragraph: number,
  out: Uint8Array,
  ignored: ((offset: number) => boolean) | undefined
): void {
  const n = end - start;
  if (n === 0) {
    return;
  }
  // Paragraph-relative copies: `original` for the rules that read a
  // character's own class (W1's NSM after a bracket, L1), `types` for
  // the ones that rewrite it.
  const original = allClasses.slice(start, end);
  if (ignored !== undefined) {
    for (let i = 0; i < n; i++) {
      if (ignored(start + i)) {
        original[i] = BN;
      }
    }
  }
  const types = original.slice();
  const levels = new Uint8Array(n);

  // BD9: each isolate initiator's matching PDI, and back.
  const matching = new Int32Array(n).fill(-1);
  const matchedBy = new Int32Array(n).fill(-1);
  {
    const open: number[] = [];
    for (let i = 0; i < n; i++) {
      if (isIsolateInitiator(types[i])) {
        open.push(i);
      } else if (types[i] === PDI && open.length > 0) {
        const initiator = open.pop()!;
        matching[initiator] = i;
        matchedBy[i] = initiator;
      }
    }
  }

  // X1 to X8: the directional status stack.
  const stackLevel: number[] = [paragraph];
  const stackOverride: number[] = [-1];
  const stackIsolate: boolean[] = [false];
  let overflowIsolates = 0;
  let overflowEmbeddings = 0;
  let validIsolates = 0;
  for (let i = 0; i < n; i++) {
    const kind = types[i];
    const top = stackLevel.length - 1;
    switch (kind) {
      case RLE:
      case LRE:
      case RLO:
      case LRO: {
        const level = kind === RLE || kind === RLO ? (stackLevel[top] + 1) | 1 : (stackLevel[top] + 2) & ~1;
        levels[i] = stackLevel[top];
        if (level <= MAX_DEPTH && overflowIsolates === 0 && overflowEmbeddings === 0) {
          stackLevel.push(level);
          stackOverride.push(kind === RLO ? R : kind === LRO ? L : -1);
          stackIsolate.push(false);
        } else if (overflowIsolates === 0) {
          overflowEmbeddings++;
        }
        break;
      }
      case RLI:
      case LRI:
      case FSI: {
        levels[i] = stackLevel[top];
        if (stackOverride[top] >= 0) {
          types[i] = stackOverride[top];
        }
        const rtlIsolate =
          kind === RLI ||
          (kind === FSI && firstStrongIsRtl(original, i + 1, matching[i] < 0 ? n : matching[i], matching));
        const level = rtlIsolate ? (stackLevel[top] + 1) | 1 : (stackLevel[top] + 2) & ~1;
        if (level <= MAX_DEPTH && overflowIsolates === 0 && overflowEmbeddings === 0) {
          validIsolates++;
          stackLevel.push(level);
          stackOverride.push(-1);
          stackIsolate.push(true);
        } else {
          overflowIsolates++;
        }
        break;
      }
      case PDI: {
        if (overflowIsolates > 0) {
          overflowIsolates--;
        } else if (validIsolates > 0) {
          overflowEmbeddings = 0;
          while (!stackIsolate[stackIsolate.length - 1]) {
            stackLevel.pop();
            stackOverride.pop();
            stackIsolate.pop();
          }
          stackLevel.pop();
          stackOverride.pop();
          stackIsolate.pop();
          validIsolates--;
        }
        const last = stackLevel.length - 1;
        levels[i] = stackLevel[last];
        if (stackOverride[last] >= 0) {
          types[i] = stackOverride[last];
        }
        break;
      }
      case PDF: {
        if (overflowIsolates > 0) {
          // Nothing: the PDF is inside an isolate that overflowed.
        } else if (overflowEmbeddings > 0) {
          overflowEmbeddings--;
        } else if (!stackIsolate[top] && stackLevel.length >= 2) {
          stackLevel.pop();
          stackOverride.pop();
          stackIsolate.pop();
        }
        levels[i] = stackLevel[stackLevel.length - 1];
        break;
      }
      case B:
        levels[i] = paragraph;
        break;
      case BN:
        levels[i] = stackLevel[top];
        break;
      default:
        levels[i] = stackLevel[top];
        if (stackOverride[top] >= 0) {
          types[i] = stackOverride[top];
        }
    }
  }

  // X9 and X10: level runs over what is not removed, chained into
  // isolating run sequences across each isolate's initiator and PDI.
  const runs: number[][] = [];
  const runOf = new Int32Array(n).fill(-1);
  {
    let current: number[] | null = null;
    let currentLevel = -1;
    for (let i = 0; i < n; i++) {
      if (isRemoved(types[i])) {
        continue;
      }
      if (current === null || levels[i] !== currentLevel) {
        current = [];
        currentLevel = levels[i];
        runs.push(current);
      }
      current.push(i);
      runOf[i] = runs.length - 1;
    }
  }
  const sequences: number[][] = [];
  for (const run of runs) {
    const first = run[0];
    if (original[first] === PDI && matchedBy[first] >= 0 && !isRemoved(types[matchedBy[first]])) {
      continue;
    }
    const sequence = run.slice();
    for (;;) {
      const last = sequence[sequence.length - 1];
      if (!isIsolateInitiator(original[last]) || matching[last] < 0) {
        break;
      }
      const next = runOf[matching[last]];
      if (next < 0) {
        break;
      }
      for (const index of runs[next]) {
        sequence.push(index);
      }
    }
    sequences.push(sequence);
  }

  // sos and eos come from the explicit levels, so every sequence's are
  // found before any sequence's implicit levels are written.
  const bounds = sequences.map(sequence => sequenceBounds(sequence, types, original, levels, paragraph, n));
  for (let s = 0; s < sequences.length; s++) {
    resolveSequence(sequences[s], types, original, levels, bounds[s][0], bounds[s][1], text, start);
  }

  // Removed characters take the level before them.
  let previous = paragraph;
  for (let i = 0; i < n; i++) {
    if (isRemoved(types[i])) {
      levels[i] = previous;
    } else {
      previous = levels[i];
    }
  }
  out.set(levels, start);
}

/** The level of the nearest character `from` and away in `step`, not removed; or the paragraph's. */
function neighbourLevel(
  types: Uint8Array,
  levels: Uint8Array,
  from: number,
  step: number,
  n: number,
  paragraph: number
): number {
  for (let i = from; i >= 0 && i < n; i += step) {
    if (!isRemoved(types[i])) {
      return levels[i];
    }
  }
  return paragraph;
}

/**
 * X10's sos and eos: the direction of the higher of the sequence's
 * level and its neighbour's, the neighbour past an isolate initiator
 * that ends the sequence being the paragraph.
 */
function sequenceBounds(
  sequence: readonly number[],
  types: Uint8Array,
  original: Uint8Array,
  levels: Uint8Array,
  paragraph: number,
  n: number
): [number, number] {
  const level = levels[sequence[0]];
  const last = sequence[sequence.length - 1];
  const before = neighbourLevel(types, levels, sequence[0] - 1, -1, n, paragraph);
  const after = isIsolateInitiator(original[last])
    ? paragraph
    : neighbourLevel(types, levels, last + 1, 1, n, paragraph);
  return [Math.max(level, before) % 2 === 1 ? R : L, Math.max(level, after) % 2 === 1 ? R : L];
}

function resolveSequence(
  sequence: readonly number[],
  types: Uint8Array,
  original: Uint8Array,
  levels: Uint8Array,
  sos: number,
  eos: number,
  text: string,
  start: number
): void {
  const length = sequence.length;
  const level = levels[sequence[0]];
  const embedding = level % 2 === 1 ? R : L;

  // The sequence's types, read and rewritten through `t`.
  const t = new Uint8Array(length);
  for (let k = 0; k < length; k++) {
    t[k] = types[sequence[k]];
  }

  // W1: a non-spacing mark takes the class of what it follows; after an
  // isolate initiator or a PDI, or at the start, it is ON or sos.
  for (let k = 0; k < length; k++) {
    if (t[k] === NSM) {
      if (k === 0) {
        t[k] = sos;
      } else {
        const prior = t[k - 1];
        t[k] = isIsolateInitiator(prior) || prior === PDI ? ON : prior;
      }
    }
  }
  // W2: a European number after an Arabic letter is an Arabic number.
  // W3: an Arabic letter is then R.
  {
    let strong = sos;
    for (let k = 0; k < length; k++) {
      const kind = t[k];
      if (kind === L || kind === R || kind === AL) {
        strong = kind;
      } else if (kind === EN && strong === AL) {
        t[k] = AN;
      }
    }
    for (let k = 0; k < length; k++) {
      if (t[k] === AL) {
        t[k] = R;
      }
    }
  }
  // W4: one separator between two numbers of a kind joins them.
  for (let k = 1; k < length - 1; k++) {
    const kind = t[k];
    if (kind === ES && t[k - 1] === EN && t[k + 1] === EN) {
      t[k] = EN;
    } else if (kind === CS) {
      const prior = t[k - 1];
      if ((prior === EN || prior === AN) && t[k + 1] === prior) {
        t[k] = prior;
      }
    }
  }
  // W5: terminators next to a European number are part of it.
  for (let k = 0; k < length; k++) {
    if (t[k] !== ET) {
      continue;
    }
    let end = k;
    while (end < length && t[end] === ET) {
      end++;
    }
    if ((k > 0 && t[k - 1] === EN) || (end < length && t[end] === EN)) {
      for (let m = k; m < end; m++) {
        t[m] = EN;
      }
    }
    k = end - 1;
  }
  // W6: the separators and terminators left are neutral.
  for (let k = 0; k < length; k++) {
    const kind = t[k];
    if (kind === ES || kind === ET || kind === CS) {
      t[k] = ON;
    }
  }
  // W7: a European number after left-to-right text is left to right.
  {
    let strong = sos;
    for (let k = 0; k < length; k++) {
      const kind = t[k];
      if (kind === L || kind === R) {
        strong = kind;
      } else if (kind === EN && strong === L) {
        t[k] = L;
      }
    }
  }

  // N0: bracket pairs take the direction of what they enclose.
  resolveBrackets(sequence, t, original, text, start, embedding, sos);

  // N1 and N2: a run of neutrals between two strong types of one
  // direction takes it (numbers count as R); any other, the embedding's.
  for (let k = 0; k < length; k++) {
    if (!isNeutralOrIsolate(t[k])) {
      continue;
    }
    let end = k;
    while (end < length && isNeutralOrIsolate(t[end])) {
      end++;
    }
    const prior = k === 0 ? sos : strongDirection(t[k - 1]);
    const next = end === length ? eos : strongDirection(t[end]);
    const resolved = prior === next ? prior : embedding;
    for (let m = k; m < end; m++) {
      t[m] = resolved;
    }
    k = end - 1;
  }

  // I1 and I2: implicit levels.
  for (let k = 0; k < length; k++) {
    const index = sequence[k];
    const kind = t[k];
    if (level % 2 === 0) {
      if (kind === R) {
        levels[index] = level + 1;
      } else if (kind === AN || kind === EN) {
        levels[index] = level + 2;
      }
    } else if (kind === L || kind === EN || kind === AN) {
      levels[index] = level + 1;
    }
    types[index] = kind;
  }
}

/** L or R for a resolved strong type, numbers counting as R. */
function strongDirection(kind: number): number {
  return kind === L ? L : R;
}

function resolveBrackets(
  sequence: readonly number[],
  t: Uint8Array,
  original: Uint8Array,
  text: string,
  start: number,
  embedding: number,
  sos: number
): void {
  // BD16: the bracket pairs, in the order of their opening brackets.
  const pairs: [number, number][] = [];
  const stack: { close: number; at: number }[] = [];
  for (let k = 0; k < sequence.length; k++) {
    if (t[k] !== ON) {
      continue;
    }
    const code = text.charCodeAt(start + sequence[k]);
    const close = OPENING.get(code);
    if (close !== undefined) {
      if (stack.length === MAX_BRACKETS) {
        break;
      }
      stack.push({ close: canonicalBracket(close), at: k });
      continue;
    }
    if (CLOSING.has(code)) {
      const wanted = canonicalBracket(code);
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].close === wanted) {
          pairs.push([stack[s].at, k]);
          stack.length = s;
          break;
        }
      }
    }
  }
  if (pairs.length === 0) {
    return;
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const opposite = embedding === L ? R : L;
  for (const [open, close] of pairs) {
    let found = -1;
    for (let k = open + 1; k < close; k++) {
      const kind = t[k];
      if (kind === L || kind === R || kind === EN || kind === AN) {
        const direction = strongDirection(kind);
        if (direction === embedding) {
          found = embedding;
          break;
        }
        found = direction;
      }
    }
    if (found < 0) {
      continue;
    }
    let resolved = embedding;
    if (found === opposite) {
      // Only the opposite direction inside: the context before the
      // opening bracket decides between it and the embedding's.
      let context = sos;
      for (let k = open - 1; k >= 0; k--) {
        const kind = t[k];
        if (kind === L || kind === R || kind === EN || kind === AN) {
          context = strongDirection(kind);
          break;
        }
      }
      resolved = context === opposite ? opposite : embedding;
    }
    setBracket(t, original, sequence, open, resolved);
    setBracket(t, original, sequence, close, resolved);
  }
}

/** Sets a bracket's type, and that of the non-spacing marks on it. */
function setBracket(t: Uint8Array, original: Uint8Array, sequence: readonly number[], at: number, kind: number): void {
  t[at] = kind;
  for (let k = at + 1; k < sequence.length && original[sequence[k]] === NSM; k++) {
    t[k] = kind;
  }
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

/**
 * L1 for one line: the levels of `[start, end)` with segment
 * separators, and the blanks and isolate controls before them and at
 * the end of the line, put back to the paragraph's level.
 */
export function lineLevels(
  levels: Uint8Array,
  classes: Uint8Array,
  start: number,
  end: number,
  rtl: boolean
): Uint8Array {
  const paragraph = rtl ? 1 : 0;
  const out = levels.slice(start, end);
  let trailing = true;
  for (let i = end - 1; i >= start; i--) {
    const kind = classes[i];
    if (kind === S || kind === B) {
      out[i - start] = paragraph;
      trailing = true;
    } else if (kind === WS || isIsolateInitiator(kind) || kind === PDI || isRemoved(kind)) {
      if (trailing) {
        out[i - start] = paragraph;
      }
    } else {
      trailing = false;
    }
  }
  return out;
}

/**
 * L2 over runs: the order to draw `levels.length` runs in, from left to
 * right, given each run's level. From the highest level down to the
 * lowest odd one, every maximal stretch of runs at that level or above
 * is reversed.
 */
export function reorderRuns(levels: readonly number[]): number[] {
  const order = levels.map((_, index) => index);
  let highest = 0;
  let lowestOdd = Infinity;
  for (const level of levels) {
    highest = Math.max(highest, level);
    if (level % 2 === 1) {
      lowestOdd = Math.min(lowestOdd, level);
    }
  }
  // With no odd level on the line every run is left to right, and
  // reversing each even level twice would change nothing.
  for (let level = highest; level >= lowestOdd; level--) {
    let k = 0;
    while (k < order.length) {
      if (levels[order[k]] < level) {
        k++;
        continue;
      }
      let end = k;
      while (end < order.length && levels[order[end]] >= level) {
        end++;
      }
      for (let a = k, b = end - 1; a < b; a++, b--) {
        const swap = order[a];
        order[a] = order[b];
        order[b] = swap;
      }
      k = end;
    }
  }
  return order;
}
