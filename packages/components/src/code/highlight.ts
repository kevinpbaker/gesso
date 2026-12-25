import { UNKNOWN, type CodeDocument, type CodeLine } from './document';
import { CODE_TOKEN_KINDS, type CodeLanguage, type CodeTokenKind } from './language';

/**
 * Longer than this a line is drawn plain: it is a bundle or a data file,
 * and colouring one line of it would take the frame.
 */
const LONGEST_COLOURED = 5000;

/**
 * How many lines may be coloured for the frame being drawn. Two or three
 * screens: a scroll never waits, and a jump into a part of a file nobody
 * has read yet draws it as if it began there, until the work between
 * frames has reached it.
 */
export const LINES_IN_A_FRAME = 300;

const NO_RUNS = new Uint32Array(0);

/**
 * The colours of a document's lines.
 *
 * A line's colours depend on the state the line before it ended in, and
 * so on every line above it. The states are worked out once from the top,
 * between frames, and kept on the lines. An edit makes them doubtful from
 * the line it changed, and walking on from there finds each line that
 * starts as it did before with its answer already on it: a comparison,
 * not a colouring. The runs of a line are kept only once it is drawn, so
 * a file nobody has scrolled through costs a state a line.
 *
 * A language that throws would do it on every frame, so it is asked once
 * and then left out: the text is drawn plain, and the failure is
 * reported.
 */
export class CodeHighlighter {
  private broken = false;

  constructor(
    readonly document: CodeDocument,
    private readonly language: CodeLanguage | null,
    private readonly failed: (error: unknown) => void = () => {}
  ) {
    // Whatever another language left on the lines means nothing in this one.
    document.coloured = 0;
    document.each(0, document.lineCount, line => {
      line.before = UNKNOWN;
      line.after = UNKNOWN;
      line.runs = null;
    });
  }

  /** Whether every line's state is known. */
  get done(): boolean {
    return this.language === null || this.broken || this.document.coloured >= this.document.lineCount;
  }

  /**
   * Works out the states of the lines up to `to`, or until `stop` says
   * so, or until `most` lines have been coloured. True when it got there.
   */
  advance(to: number, stop: () => boolean = () => false, most = Infinity): boolean {
    const { document, language } = this;
    if (language === null || this.broken || document.coloured >= to) {
      return true;
    }
    const from = document.coloured;
    let state = from === 0 ? language.start : document.line(from - 1).after;
    let worked = 0;
    let reached = from;
    document.each(from, to, line => {
      if (line.before !== state || line.after === UNKNOWN) {
        if (worked >= most || (worked % 16 === 15 && stop())) {
          return false;
        }
        worked++;
        line.after = this.colour(line, state, null);
        line.before = state;
      }
      state = line.after;
      reached++;
      return true;
    });
    document.coloured = reached;
    return reached >= to;
  }

  /**
   * A line's runs, three numbers each: where it starts, where it ends and
   * which of `CODE_TOKEN_KINDS` it is. A line whose state is not known yet
   * is coloured as if the file began with it.
   */
  runsOf(line: CodeLine): Uint32Array {
    const { language } = this;
    if (language === null || this.broken) {
      return NO_RUNS;
    }
    const state = line.before === UNKNOWN ? language.start : line.before;
    if (line.runs === null || line.runsFrom !== state) {
      const runs: number[] = [];
      this.colour(line, state, runs);
      line.runs = Uint32Array.from(runs);
      line.runsFrom = state;
    }
    return line.runs;
  }

  private colour(line: CodeLine, state: unknown, runs: number[] | null): unknown {
    if (line.text.length > LONGEST_COLOURED || this.broken) {
      return state;
    }
    let at = 0;
    try {
      return this.language!.tokenize(line.text, state, (from, to, kind) => {
        // Held to the line and to left to right, so a language's slip costs a colour and not the line's text.
        const start = Math.max(at, from);
        const end = Math.min(to, line.text.length);
        if (runs !== null && end > start) {
          runs.push(start, end, KIND_INDEX.get(kind) ?? 0);
          at = end;
        }
      });
    } catch (error) {
      this.broken = true;
      this.failed(error);
      return state;
    }
  }
}

const KIND_INDEX: ReadonlyMap<CodeTokenKind, number> = new Map(CODE_TOKEN_KINDS.map((kind, i) => [kind, i]));
