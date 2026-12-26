import { bidiClasses, lineLevels, mayHaveRightToLeft, reorderRuns, resolveLevels } from './Bidi';
import type { ParagraphLayout, SpannedRuns, TextLineRun, TextMeasureRequest, TextRunMeasurer } from './TextMeasurer';
import { spannedRunsFor, TAB } from './TextMeasurer';

/**
 * What a paragraph's lines are cut into pieces with: the request they
 * were laid out for, and the measurer that laid them out. A piece is
 * measured once, here, in the font of the run it is in, by the same
 * measurer as the line it is part of.
 */
export interface LineShaping {
  readonly request: TextMeasureRequest;
  readonly measurer: Pick<TextRunMeasurer, 'measureRunWidth'>;
}

/** One paragraph's pieces for one direction and one measurer. */
interface Memo {
  readonly rtl: boolean;
  readonly measurer: LineShaping['measurer'];
  readonly text: string;
  /** Empty when `levels` is null: nothing was classified. */
  readonly classes: Uint8Array;
  /** Null when nothing in the paragraph can be drawn right to left. */
  readonly levels: Uint8Array | null;
  readonly spanned: SpannedRuns | undefined;
  readonly request: TextMeasureRequest;
  /** Per line: its pieces, undefined for a line drawn whole, or not yet computed. */
  readonly lines: (readonly TextLineRun[] | undefined | typeof PENDING)[];
}

const PENDING = Symbol('pending');
const NO_CLASSES = new Uint8Array(0);

/**
 * Pieces remembered by the paragraph they were cut from. A laid-out
 * paragraph is shared and cached by its measurer, and paint asks for
 * it on every frame, so a line is cut and measured once for as long as
 * its paragraph is remembered, which is what keeps a mixed line as
 * cheap to paint as a plain one.
 */
const memos = new WeakMap<ParagraphLayout, Memo[]>();

/** Paragraphs found to hold nothing right to left, with the text they were found for. */
const plain = new WeakMap<ParagraphLayout, string>();

/**
 * A line's pieces in the order they are drawn, from left to right,
 * each with its own direction and its x from the line's left edge; or
 * undefined for a line drawn whole, in the paragraph's direction.
 *
 * A piece is a stretch of the line at one bidi level (UAX #9, see
 * `Bidi.ts`) and in one run, so a run that a level boundary crosses is
 * cut in two, and a level run that crosses a run boundary is cut too.
 * Hidden runs take no room and have no piece. The pieces are reordered
 * by L2; inside one, the characters are drawn by the platform in the
 * piece's direction, which orders them as the algorithm would, since
 * every character in a piece has the same level.
 *
 * An ellipsis, or the hyphen of a broken word, is a piece of its own at the end of the line in the
 * paragraph's direction, with `start === end`, in the run its text
 * ends in.
 */
export function visualRuns(
  paragraph: ParagraphLayout,
  index: number,
  rtl: boolean,
  shaping: LineShaping
): readonly TextLineRun[] | undefined {
  if (!rtl) {
    // Most paragraphs are left to right with nothing right to left in
    // them: one regular expression per paragraph, remembered, and their
    // lines are drawn as laid out.
    const text = shaping.request.text;
    const plainText = plain.get(paragraph);
    if (plainText === text) {
      return paragraph.lines[index].runs;
    }
    if (plainText === undefined && !mayHaveRightToLeft(text)) {
      plain.set(paragraph, text);
      return paragraph.lines[index].runs;
    }
  }
  const memo = memoFor(paragraph, rtl, shaping);
  const known = memo.lines[index];
  if (known !== PENDING) {
    return known;
  }
  const pieces = cutLine(memo, paragraph, index);
  memo.lines[index] = pieces;
  return pieces;
}

function memoFor(paragraph: ParagraphLayout, rtl: boolean, shaping: LineShaping): Memo {
  let list = memos.get(paragraph);
  if (list === undefined) {
    list = [];
    memos.set(paragraph, list);
  }
  const { request, measurer } = shaping;
  for (const memo of list) {
    if (
      memo.rtl === rtl &&
      memo.measurer === measurer &&
      memo.text === request.text &&
      memo.request.spans === request.spans
    ) {
      return memo;
    }
  }
  const text = request.text;
  const spanned = spannedRunsFor(request, measurer);
  const bidi = rtl || mayHaveRightToLeft(text);
  const classes = bidi ? bidiClasses(text) : NO_CLASSES;
  const levels = bidi
    ? resolveLevels(text, rtl, classes, spanned === undefined ? undefined : offset => spanned.hiddenAt(offset))
    : null;
  const memo: Memo = {
    rtl,
    measurer,
    text,
    classes,
    levels,
    spanned,
    request,
    lines: Array.from<typeof PENDING>({ length: paragraph.lines.length }).fill(PENDING)
  };
  // A paragraph is drawn in one direction, so the list holds one memo
  // in practice; it is a list for the measurer a spec swaps in.
  if (list.length >= 4) {
    list.shift();
  }
  list.push(memo);
  return memo;
}

function cutLine(memo: Memo, paragraph: ParagraphLayout, index: number): readonly TextLineRun[] | undefined {
  const line = paragraph.lines[index];
  if (memo.levels === null) {
    return line.runs;
  }
  const { text, rtl, spanned } = memo;
  const start = line.start;
  const end = line.end;
  const base = rtl ? 1 : 0;
  const levels = lineLevels(memo.levels, memo.classes, start, end, rtl);
  let uniform = true;
  for (let i = start; i < end; i++) {
    if (levels[i - start] !== base && (spanned === undefined || !spanned.hiddenAt(i))) {
      uniform = false;
      break;
    }
  }
  if (uniform) {
    if (line.runs === undefined || !rtl) {
      return line.runs;
    }
    // One level, right to left: the runs as laid out, last first.
    return place(
      [...line.runs].reverse().map(run => ({ ...run, rtl: true })),
      0
    );
  }

  // Pieces in logical order: cut where the level or the run changes.
  const pieces: TextLineRun[] = [];
  const pieceLevels: number[] = [];
  let from = -1;
  let fromLevel = 0;
  let fromSpan = -1;
  const close = (to: number): void => {
    if (from < 0 || to <= from) {
      return;
    }
    pieces.push({
      span: fromSpan,
      start: from,
      end: to,
      // A tab is drawn as nothing; see `TextLine.runs`.
      text: text.charCodeAt(from) === TAB ? ' ' : text.slice(from, to),
      x: 0,
      width: widthOf(memo, line.runs, from, to),
      rtl: fromLevel % 2 === 1
    });
    pieceLevels.push(fromLevel);
  };
  for (let i = start; i < end; i++) {
    if (spanned !== undefined && spanned.hiddenAt(i)) {
      close(i);
      from = -1;
      continue;
    }
    const level = levels[i - start];
    const span = spanned === undefined ? -1 : spanned.indexAt(i);
    // A tab is a piece of its own, as the paragraph cut it.
    const tab = text.charCodeAt(i) === TAB || text.charCodeAt(from) === TAB;
    if (from >= 0 && !tab && level === fromLevel && span === fromSpan) {
      continue;
    }
    close(i);
    from = i;
    fromLevel = level;
    fromSpan = span;
  }
  close(end);

  const ordered = reorderRuns(pieceLevels).map(k => pieces[k]);
  if (line.text.length !== end - start) {
    // Ellipsised, or broken with a hyphen: it is drawn after the text in
    // the paragraph's direction, so on the right of a left-to-right line
    // and the left of a right-to-left one.
    const at = Math.max(start, end - 1);
    const tail = line.text.slice(end - start);
    const ellipsis: TextLineRun = {
      span: spanned === undefined ? -1 : spanned.indexAt(at),
      start: end,
      end,
      text: tail,
      x: 0,
      width: spanned === undefined ? memo.measurer.measureRunWidth(tail, memo.request) : spanned.widthOf(tail, at),
      rtl
    };
    if (rtl) {
      ordered.unshift(ellipsis);
    } else {
      ordered.push(ellipsis);
    }
  }
  return place(ordered, 0);
}

/**
 * The width of `[from, to)`: a laid-out run's own when the piece is
 * that whole run, so a piece the level does not cut costs nothing.
 */
function widthOf(memo: Memo, runs: readonly TextLineRun[] | undefined, from: number, to: number): number {
  if (runs !== undefined) {
    for (const run of runs) {
      if (run.start === from && run.end === to && run.text.length === to - from) {
        return run.width;
      }
    }
  }
  return memo.spanned === undefined
    ? memo.measurer.measureRunWidth(memo.text.slice(from, to), memo.request)
    : memo.spanned.width(memo.text, from, to);
}

/** Gives each piece its x, cumulatively from `x`. */
function place(pieces: TextLineRun[], x: number): TextLineRun[] {
  let pen = x;
  for (let k = 0; k < pieces.length; k++) {
    pieces[k] = { ...pieces[k], x: pen };
    pen += pieces[k].width;
  }
  return pieces;
}
