import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Checkbox, field, form, TextInput } from 'gesso-components';
import { createChannelRegistry, createComponent, defineChannel, type ComponentContext } from 'gesso-framework';
import { jsx } from 'gesso-framework/jsx-runtime';
import { renderTest } from 'gesso-testing';

const Shop = defineChannel('forms-page-shop', {
  view: { query: '', inStock: false },
  commands: {} as {
    setQuery(next: string): void;
    setInStock(next: boolean): void;
  }
});

/** The page's filters, with the search written the way it says to, or the way it says not to. */
function mount(search: 'initial' | 'value') {
  const query = new BehaviorSubject('');
  const inStock = new BehaviorSubject(false);
  const sent: string[] = [];
  const channels = createChannelRegistry([
    {
      token: Shop,
      source: {
        view: { query, inStock },
        commands: {
          setQuery: (next: string) => void sent.push(next),
          setInStock: (next: boolean) => inStock.next(next)
        }
      }
    }
  ]);
  const Filters = (_inputs: object, ctx: ComponentContext) => {
    const shop = ctx.channel(Shop);
    const filters = form(ctx, {
      query: field({
        ...(search === 'initial' ? { initial: '' } : { value: shop.view.query }),
        onChange: shop.send.setQuery
      }),
      inStock: field({
        value: shop.view.inStock,
        onChange: shop.send.setInStock
      })
    });
    return jsx('column', {
      children: [
        jsx(TextInput, { label: 'Search', ...filters.fields.query.bind() }, 'query'),
        jsx(Checkbox, { label: 'In stock', ...filters.fields.inStock.bindAs('checked') }, 'inStock')
      ]
    });
  };
  const ui = renderTest(createComponent(Filters, {}), {
    width: 300,
    height: 160,
    channels: channels.registry
  });
  return {
    ui,
    query,
    inStock,
    sent,
    channels,
    view: channels.registry.get(Shop).view
  };
}

/**
 * What the Forms page says about a field over a channel: text belongs to
 * the form, because an answer that comes back late would take letters
 * away from the person typing, and a value set in one press belongs to
 * the channel.
 */
describe('a form field over a channel', () => {
  it.each([
    ['initial', 'mug'],
    ['value', 'm']
  ] as const)('given `%s`, holds "%s" after a late answer', async (search, held) => {
    const { ui, query, sent, channels, view } = mount(search);

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Search' }));
    for (const letter of 'mug') {
      ui.fireEvent.type(letter);
    }
    await vi.waitFor(() => expect(sent).toEqual(['m', 'mu', 'mug']));
    query.next('m');
    await vi.waitFor(() => expect(view.query.value).toBe('m'));
    await ui.settle();

    expect(ui.getSemantics(ui.getByRole('textbox', { name: 'Search' })).valueText).toBe(held);
    channels.dispose();
  });

  it('sends a press to the channel, and shows what the channel then holds', async () => {
    const { ui, inStock, channels, view } = mount('initial');
    const checked = () => ui.getSemantics(ui.getByRole('checkbox', { name: 'In stock' })).states?.includes('checked');
    expect(checked()).toBeFalsy();

    ui.fireEvent.click(ui.getByRole('checkbox', { name: 'In stock' }));
    await vi.waitFor(() => expect(inStock.value).toBe(true));
    await vi.waitFor(() => expect(view.inStock.value).toBe(true));
    await ui.settle();

    expect(checked()).toBe(true);
    channels.dispose();
  });
});
