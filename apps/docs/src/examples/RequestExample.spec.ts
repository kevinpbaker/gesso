import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { createComponent, serve } from 'gesso-framework';
import { renderTest, serveForTest, type ServedForTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PriceScreen, Shop } from './RequestExample';
import { findProduct, formatMoney } from './sample';

let served: ServedForTest | undefined;

afterEach(() => served?.dispose());

const MUG = findProduct('prd-01')!;

/** The shop, whose answer to a save each spec gives when it is ready to. */
function mount() {
  const lastSaved = new BehaviorSubject('');
  const saves: { cents: number; accept(): void; refuse(why: string): void }[] = [];
  served = serveForTest([
    // #region serve
    serve(Shop, {
      view: { lastSaved },
      commands: {
        product: async id => findProduct(id) ?? null,
        setPrice: async (_id, cents) => {
          await new Promise<void>((accept, refuse) =>
            saves.push({ cents, accept, refuse: why => refuse(new Error(why)) })
          );
          lastSaved.next(`Saved at ${formatMoney(cents)}`);
        }
      }
    })
    // #endregion serve
  ]);
  const ui = renderTest(createComponent(PriceScreen, { id: MUG.id }), {
    width: 340,
    height: 220,
    channels: served.registry
  });
  const button = () => ui.getByRole('button', { name: 'Save price' });
  return { ui, saves, button };
}

describe('the docs request example', () => {
  it('loads the product, then holds Save until the shop has answered', async () => {
    const { ui, saves, button } = mount();
    await ui.findByRole('button', { name: 'Save price' });

    ui.fireEvent.click(button());
    await served!.settle(() => saves.length === 1);
    ui.frame();
    expect(saves[0].cents).toBe(MUG.priceCents);
    expect(button()).toHaveSemantics({ disabled: true });

    saves[0].accept();
    await ui.findByText(`Saved at ${formatMoney(MUG.priceCents)}`);
    expect(button()).not.toHaveSemantics({ disabled: true });
  });

  it('says why under the field when the shop refuses, and lets the person try again', async () => {
    const { ui, saves, button } = mount();
    await ui.findByRole('button', { name: 'Save price' });

    ui.fireEvent.click(button());
    await served!.settle(() => saves.length === 1);
    saves[0].refuse('A price needs a manager.');

    await ui.findByText('A price needs a manager.');
    expect(button()).not.toHaveSemantics({ disabled: true });
    // The screen has it, so it is not in the error log as well.
    expect(served!.errors).toEqual([]);
  });
});
