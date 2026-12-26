import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UiChild } from 'gesso-core';
import { Button, TextArea, TextInput } from 'gesso-components';
import {
  computed,
  createApp,
  createChannelRegistry,
  createComponent,
  defineChannel,
  internalState,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';
import { Fragment, jsx } from 'gesso-framework/jsx-runtime';
import { renderTest, type Rendered } from 'gesso-testing';

/** The page as a reader sees it: one line of text, with the code marks gone. */
const page = readFileSync(join(import.meta.dirname, '../../guide/troubleshooting.md'), 'utf8')
  .replaceAll('`', '')
  .replace(/\s+/g, ' ');

const Orders = defineChannel('orders', {
  view: { orders: [] as readonly unknown[], note: '' },
  commands: {} as { write(text: string): void }
});

class Cart {}

function mount(body: (ctx: ComponentContext) => UiChild, options = {}): Rendered {
  const Screen = (_inputs: Inputs<{}>, ctx: ComponentContext): UiChild => jsx('column', { children: body(ctx) });
  return renderTest(createComponent(Screen, {}), { width: 400, height: 300, ...options });
}

/** What the framework says about a mistake, thrown or printed. */
async function saidBy(mistake: () => unknown): Promise<string> {
  const printed: unknown[] = [];
  for (const method of ['error', 'warn'] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void printed.push(...args));
  }
  try {
    await mistake();
  } catch (error) {
    printed.push((error as Error).message);
  }
  return printed.map(String).join('\n');
}

afterEach(() => vi.restoreAllMocks());

/**
 * The page is found by the words of an error, so the words have to be
 * the ones the framework says. Each row makes the mistake, and checks
 * that what comes out and what the page quotes are the same.
 */
describe('the messages the troubleshooting page quotes', () => {
  const quoted: readonly [string, () => unknown][] = [
    ['createApp() was given no render worker', () => createApp()],
    [
      'is not attached. Did you forget useChannel(...)?',
      () => mount(ctx => jsx('text', { text: ctx.channel(Orders).view.note }))
    ],
    ['was registered with neither a worker nor a source', () => createChannelRegistry([{ token: Orders }])],
    [
      "published 'orders'[0].at, which is not plain data",
      () =>
        new Promise((_, reject) => {
          const orders = new BehaviorSubject<readonly unknown[]>([{ at: new Date() }]);
          const channels = createChannelRegistry(
            [{ token: Orders, source: { view: { orders, note: new BehaviorSubject('') } } }],
            (_name, message) => reject(new Error(message))
          );
          mount(ctx => jsx('text', { text: ctx.channel(Orders).view.note }), { channels: channels.registry });
        })
    ],
    ['is not registered', () => mount(ctx => void ctx.inject(Cart) as unknown as UiChild)],
    ['is only allowed inside <text> or <button>', () => mount(() => 'Orders' as unknown as UiChild)],
    ['JSX fragments are not supported', () => mount(() => jsx(Fragment, { children: [] }))],
    ['Duplicate key', () => mount(() => [1, 1].map(key => jsx('text', { text: 'a' }, key)) as unknown as UiChild)],
    [
      "Property 'width' has an invalid length '100%'",
      () => mount(() => jsx('box', { width: '100%' as unknown as number }))
    ],
    ["cannot take 'modifiers'", () => mount(() => jsx(Button, { label: 'Pay', modifiers: [] } as { label: string }))],
    ["was given both 'value' and 'defaultValue'", () => mount(() => jsx(TextInput, { value: 'a', defaultValue: 'b' }))]
  ];

  it.each(quoted)('%s', async (words, mistake) => {
    expect(await saidBy(mistake)).toContain(words);
    expect(page).toContain(words);
  });

  it.each([
    ['packages/vite-plugin/src/index.ts', 'found no render worker beside'],
    ['packages/framework/src/app/worker/WorkerApp.ts', 'its script did not load'],
    ['packages/framework/src/app/worker/WorkerApp.ts', 'OffscreenCanvas is unavailable'],
    ['packages/framework/src/app/worker/WorkerApp.ts', '[gesso render worker: ']
  ])('%s still says "%s"', (file, words) => {
    expect(readFileSync(join(import.meta.dirname, '../../../..', file), 'utf8')).toContain(words);
    expect(page).toContain(words);
  });
});

describe('what the troubleshooting page says does not change', () => {
  it('keeps the first value of a cell read in the body, and warns about a computed but not a state', async () => {
    const count = internalState(1);
    const said = await saidBy(async () => {
      const ui = mount(() => {
        const words = computed(() => `${count.value} orders`);
        return [
          jsx('text', { text: `state ${count.value}` }, 'state'),
          jsx('text', { text: `computed ${words.value}` }, 'computed'),
          jsx('text', { text: words }, 'bound')
        ] as unknown as UiChild;
      });
      count.value = 2;
      await ui.settle();
      expect(ui.getByText('state 1')).toBeDefined();
      expect(ui.getByText('2 orders')).toBeDefined();
    });
    expect(said).not.toContain('state');
  });

  it('does not see a list changed in place, and sees a new one', async () => {
    const orders = internalState(['mug']);
    const ui = mount(() => jsx('text', { text: computed(() => orders.value.join(' and ')) }));
    orders.value.push('bowl');
    await ui.settle();
    expect(ui.getByText('mug')).toBeDefined();

    orders.value = [...orders.value, 'vase'];
    await ui.settle();
    expect(ui.getByText('mug and bowl and vase')).toBeDefined();
  });

  /** Types `Run`, lets the channel answer with the first letter only, and says what the field holds. */
  async function typed(field: 'value' | 'defaultValue'): Promise<string | undefined> {
    const note = new BehaviorSubject('');
    const written: string[] = [];
    const channels = createChannelRegistry([
      {
        token: Orders,
        source: {
          view: { orders: new BehaviorSubject([]), note },
          commands: { write: (text: string) => void written.push(text) }
        }
      }
    ]);
    const { view } = channels.registry.get(Orders);
    const ui = mount(
      ctx => {
        const notes = ctx.channel(Orders);
        const text = field === 'value' ? { value: notes.view.note } : { defaultValue: '' };
        return jsx(TextArea, { label: 'Notes', ...text, onChange: (next: string) => notes.send.write(next) });
      },
      { channels: channels.registry }
    );
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Notes' }));
    for (const letter of 'Run') {
      ui.fireEvent.type(letter);
    }
    await vi.waitFor(() => expect(written).toEqual(['R', 'Ru', 'Run']));

    note.next(written[0]!);
    await vi.waitFor(() => {
      ui.frame();
      expect(view.note.value).toBe('R');
    });
    await ui.settle();
    channels.dispose();
    return ui.getSemantics(ui.getByRole('textbox', { name: 'Notes' })).valueText;
  }

  it('takes a late answer over what was typed, unless the field keeps its own text', async () => {
    expect(await typed('value')).toBe('R');
    expect(await typed('defaultValue')).toBe('Run');
  });
});
