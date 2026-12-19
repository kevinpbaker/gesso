import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { matchingOrders, OrderResults } from './EmbeddingExample';
import { OrderSearch } from './OrderSearchContract';

let dispose: (() => void) | null = null;

/** The page's half, played by the test: its query as the view, its callback as the command. */
function mount() {
  const query = new BehaviorSubject('');
  const opened: string[] = [];
  const channels = createChannelRegistry([
    { token: OrderSearch, source: { view: { query }, commands: { open: (id: string) => opened.push(id) } } }
  ]);
  const ui: Rendered = renderTest(createComponent(OrderResults, {}), {
    width: 560,
    height: 300,
    channels: channels.registry
  });
  dispose = () => channels.dispose();
  return { ui, query, opened };
}

afterEach(() => {
  dispose?.();
  dispose = null;
});

/**
 * The page claims the page's state reaches the embedded app as a
 * channel's view, and the app's actions reach the page as callbacks.
 */
describe('the docs embedding example', () => {
  it('follows the query the page serves', async () => {
    const { ui, query } = mount();
    const target = matchingOrders('')[3]!;
    await ui.findByText(matchingOrders('')[0]!.id);

    query.next(String(target.number));

    await ui.findByText(/^1 order$/);
    expect(ui.getByText(target.id)).toBeDefined();
    expect(ui.queryByText(matchingOrders('')[0]!.id)).toBeNull();
  });

  it('hands Open back to the page as a command', async () => {
    const { ui, opened } = mount();
    const newest = matchingOrders('')[0]!;
    await ui.findByText(newest.id);

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Open' })[0]!);

    await expect.poll(() => opened).toEqual([newest.id]);
  });
});
