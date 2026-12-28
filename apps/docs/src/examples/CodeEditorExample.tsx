import { percent, type UiChild } from 'gesso-core';
import {
  Button,
  Checkbox,
  CodeEditor,
  FindBar,
  jsonLanguage,
  SegmentedControl,
  typescriptLanguage,
  wordCompletions,
  type CodeCompletion,
  type CodeCompletionSource,
  type CodeEditorHandle
} from 'gesso-components';
import { computed, FindService, internalState, type ComponentContext, type Inputs } from 'gesso-framework';

const DISCOUNT = `import { formatMoney, type Order } from './orders';

/** Ten per cent off a customer's third order, and every one after it. */
export function discount(order: Order, placed: number): number {
  if (placed < 3 || order.lines.length === 0) {
    return 0;
  }
  const total = order.lines.reduce((sum, line) => sum + line.cents * line.count, 0);
  return Math.round(total * 0.1);
}

// Shown under the total, where the customer can check it.
export const label = (cents: number) => \`You saved \${formatMoney(cents)}\`;
`;

const SHOP = `{
  "name": "Juniper",
  "currency": "USD",
  "shipping": { "flatCents": 600, "freeOverCents": 7500 },
  "open": true
}
`;

/** A hundred thousand lines, as a generated file has them. */
const catalogue = (): string => {
  const lines = ['// Generated from the stock list. Edit it as you would a short file.', 'export const stock = ['];
  while (lines.length < 99_999) {
    const n = lines.length - 1;
    lines.push(`  { id: 'jn-${String(n).padStart(5, '0')}', cents: ${600 + (n % 90) * 50}, left: ${n % 13} },`);
  }
  lines.push('];');
  return lines.join('\n');
};

// #region completions
/** What an order and its lines hold, as a language server would answer. */
const MEMBERS: readonly CodeCompletion[] = [
  { label: 'lines', detail: 'OrderLine[]', kind: 'property' },
  { label: 'cents', detail: 'number', kind: 'property' },
  { label: 'count', detail: 'number', kind: 'property' },
  { label: 'customer', detail: 'string', kind: 'property' }
];

/** After a dot, the members; anywhere else, the words of the file. */
const complete: CodeCompletionSource = request => (/\.\w*$/.test(request.before) ? MEMBERS : wordCompletions(request));
// #endregion completions

// #region editor
const FILES = [
  { value: 'discount.ts', label: 'discount.ts', language: typescriptLanguage, text: () => DISCOUNT },
  { value: 'shop.json', label: 'shop.json', language: jsonLanguage, text: () => SHOP },
  { value: 'stock.ts', label: '100,000 lines', language: typescriptLanguage, text: catalogue }
];

/** Three files in one editor, with find and replace, and the caret's place under it. */
export function ShopCode(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const find = ctx.inject(FindService);
  let editor: CodeEditorHandle | null = null;

  const name = internalState('discount.ts');
  const wrap = internalState(false);
  const place = internalState({ line: 1, column: 1 });
  const file = computed(() => FILES.find(one => one.value === name.value)!);

  return (
    <column gap={8} padding={12} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center" flexWrap="wrap">
        <SegmentedControl
          label="File"
          size="small"
          options={FILES}
          value={name}
          onChange={next => (name.value = next)}
        />
        <Button label="Find" size="small" variant="outlined" onClick={() => find.openFind()} />
        <Checkbox label="Wrap lines" checked={wrap} onChange={next => (wrap.value = next)} />
      </row>
      <box position="relative" flexGrow={1} minHeight={0}>
        <CodeEditor
          width={percent(100)}
          height={percent(100)}
          label={name}
          value={computed(() => file.value.text())}
          language={computed(() => file.value.language)}
          completions={complete}
          wrap={wrap}
          onSelectionChange={({ position }) => (place.value = position)}
          editorRef={next => {
            editor = next;
            find.setSource(next === null ? null : next.find);
          }}
        />
        <FindBar />
      </box>
      <row gap={12} y="center">
        <text textStyle="bodySmall" color="textMuted" flexGrow={1}>
          {computed(() => `Line ${place.value.line}, column ${place.value.column}`)}
        </text>
        <Button label="Fold all" size="small" variant="plain" onClick={() => editor?.run('foldAll')} />
        <Button label="Unfold all" size="small" variant="plain" onClick={() => editor?.run('unfoldAll')} />
        <Button label="Undo" size="small" variant="plain" onClick={() => editor?.run('undo')} />
        <Button label="Redo" size="small" variant="plain" onClick={() => editor?.run('redo')} />
      </row>
    </column>
  );
}
// #endregion editor
