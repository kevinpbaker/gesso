import { percent, type UiChild, type UiTextSpan } from 'gesso-core';
import { Each, ShellService, type ComponentContext, type Inputs } from 'gesso-framework';

/**
 * Juniper's care guide, written in markdown and drawn as one paragraph
 * node per block.
 *
 * Every block below is a single `<text>` element with a `spans` array:
 * the runs' texts concatenated are the paragraph, so the whole guide
 * selects, copies and is found by find-in-page exactly as plain text
 * is, and a run only decides what its stretch is drawn in.
 */
export const CARE_GUIDE = `# Caring for your stoneware

Every piece is fired to **cone 6**, so it is safe in the dishwasher, the
microwave and the oven. Let a bowl warm up *slowly* before a hot oven,
and never move it straight from the freezer. The glaze code, such as
\`SO-12\`, is under the base, and our [glaze guide](https://juniper.example/glazes)
shows each one.

## When something chips

A chip on a rim is covered for a year. Send a photo and your order
number to [support](https://juniper.example/support), and we replace the
piece or refund it. Read the [returns policy](https://juniper.example/returns)
before you send anything back.`;

// #region blocks
/** A block of the document: a heading at some level, or a paragraph. */
export interface MarkdownBlock {
  /** 0 for a paragraph, 1 or 2 for a heading. */
  readonly level: number;
  readonly spans: readonly UiTextSpan[];
}

/**
 * A deliberately small markdown reader: blank lines separate blocks,
 * a leading `#` or `##` makes a heading, and inside a block `**bold**`,
 * `*italic*`, `` `code` `` and `[label](href)` become runs.
 *
 * It is short because the interesting part is not the parsing. What
 * matters is what it produces: a flat list of runs per block, which is
 * exactly what a `<text>` element takes.
 */
export function markdownBlocks(source: string, onLink: (href: string) => void): MarkdownBlock[] {
  return source
    .split(/\n{2,}/)
    .map(block => block.trim())
    .filter(block => block.length > 0)
    .map(block => {
      const heading = /^(#{1,2})\s+/.exec(block);
      const level = heading === null ? 0 : heading[1].length;
      // A wrapped source line is one paragraph, so the newlines inside
      // a block are spaces rather than breaks, as markdown has them.
      const text = block.slice(heading?.[0].length ?? 0).replace(/\s*\n\s*/g, ' ');
      return { level, spans: inlineSpans(text, onLink) };
    });
}

/** The four inline forms, in one pass, longest marker first. */
const INLINE = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;

function inlineSpans(text: string, onLink: (href: string) => void): UiTextSpan[] {
  const spans: UiTextSpan[] = [];
  let at = 0;
  INLINE.lastIndex = 0;
  for (let match = INLINE.exec(text); match !== null; match = INLINE.exec(text)) {
    if (match.index > at) {
      spans.push({ text: text.slice(at, match.index) });
    }
    const [, bold, italic, code, label, href] = match;
    if (bold !== undefined) {
      spans.push({ text: bold, fontWeight: 700 });
    } else if (italic !== undefined) {
      spans.push({ text: italic, fontStyle: 'italic' });
    } else if (code !== undefined) {
      spans.push({ text: code, fontFamily: 'monospace', backgroundColor: 'surfaceSunken' });
    } else {
      spans.push({
        text: label,
        color: 'primary',
        textDecoration: 'underline',
        link: { href, onClick: () => onLink(href) }
      });
    }
    at = match.index + match[0].length;
  }
  if (at < text.length) {
    spans.push({ text: text.slice(at) });
  }
  return spans;
}
// #endregion blocks

// #region document
/**
 * One `<text>` per block, and nothing else. A heading is the same
 * element as a paragraph with another role from the type scale.
 */
function Document(inputs: Inputs<{ blocks: readonly MarkdownBlock[] }>): UiChild {
  return (
    <column gap={12} width={percent(100)}>
      <Each of={inputs.blocks} by={(_block, index) => index}>
        {block => (
          <text
            spans={block.spans}
            textStyle={block.level === 1 ? 'title' : block.level === 2 ? 'bodyLarge' : 'body'}
            fontWeight={block.level === 0 ? undefined : 600}
            width={percent(100)}
          />
        )}
      </Each>
    </column>
  );
}
// #endregion document

export function RichText(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const blocks = markdownBlocks(CARE_GUIDE, href => shell.openUrl(href));

  return (
    <column x="center" width={percent(100)} height={percent(100)} padding={16}>
      <column
        width={percent(100)}
        maxWidth={520}
        padding={20}
        borderRadius={10}
        borderWidth={1}
        borderColor="borderSubtle"
        backgroundColor="surface">
        <Document blocks={blocks} />
      </column>
    </column>
  );
}
