import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductScreen, RETIRED_ID } from './RecipeLoadingExample';
import { juniperShop, ProductPage, type ShopApi } from './RecipeLoadingStore';
import { findProduct, type Product } from './sample';

const SIZE = { width: 340, height: 240 };

/** A shop whose every answer waits until the test gives it. */
function heldShop() {
  const products: { id: string; answer: (product: Product | null) => void; refuse: (error: Error) => void }[] = [];
  const features: { id: string; featured: boolean; answer: (ok: boolean) => void }[] = [];
  const api: ShopApi = {
    product: id =>
      new Promise((answer, refuse) => {
        products.push({ id, answer, refuse });
      }),
    feature: (id, featured) =>
      new Promise(answer => {
        features.push({ id, featured, answer });
      })
  };
  return { api, products, features };
}

function mount(api: ShopApi): { ui: Rendered; page: ProductPage } {
  const page = new ProductPage(api);
  const ui = renderTest(createComponent(ProductScreen, { page }), SIZE);
  return { ui, page };
}

/** Lets the promises settle, then draws a frame. */
async function settle(ui: Rendered): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  ui.frame();
}

const MUG = findProduct('prd-01')!;
const BOWL = findProduct('prd-07')!;

describe('the loading-and-saving recipe', () => {
  it('shows a skeleton while a product loads, then the product', async () => {
    const shop = heldShop();
    const { ui, page } = mount(shop.api);
    const opened = page.open(MUG.id);
    ui.frame();
    expect(page.product.status.value).toBe('loading');
    expect(ui.textOf()).not.toContain(`${MUG.glaze} glaze`);

    shop.products[0].answer(MUG);
    await opened;
    ui.frame();
    expect(page.product.status.value).toBe('ready');
    expect(ui.textOf()).toContain(`${MUG.stock} on the shelf`);
    expect(ui.textOf()).toContain(`${MUG.glaze} glaze`);
  });

  it('opens a product from the chooser, and keeps only the answer to the last request', async () => {
    const shop = heldShop();
    const { ui, page } = mount(shop.api);
    void page.open(MUG.id);
    ui.frame();
    ui.fireEvent.focus(ui.getByRole('combobox', { name: 'Product' }));
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    ui.fireEvent.click(ui.getByRole('option', { name: BOWL.name }));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('combobox', { name: 'Product' })).valueText).toBe(BOWL.name);

    shop.products[1].answer(BOWL);
    shop.products[0].answer(MUG);
    await settle(ui);

    expect(page.product.value.value).toBe(BOWL);
    expect(ui.textOf()).toContain(`${BOWL.glaze} glaze`);
    expect(ui.textOf()).not.toContain(`${MUG.glaze} glaze`);
  });

  it('shows the failure with a retry, and the retry loads the product', async () => {
    const { ui, page } = mount(juniperShop(0));
    await page.open('prd-16');
    ui.frame();
    expect(page.product.status.value).toBe('failed');
    expect(ui.textOf()).toContain('The shop did not answer in time.');

    ui.fireEvent.click(ui.getByRole('button', { name: 'Try again' }));
    await page.product.settled;
    ui.frame();
    expect(page.product.status.value).toBe('ready');
    expect(ui.textOf()).toContain('Moss planter');
  });

  it('says so when the shop no longer sells the product', async () => {
    const { ui, page } = mount(juniperShop(0));
    await page.open(RETIRED_ID);
    ui.frame();
    expect(page.product.status.value).toBe('missing');
    expect(ui.textOf()).toContain('Juniper no longer sells this product.');
    expect(ui.queryByRole('switch', { name: 'In the shop window' })).toBeNull();
  });

  it('fits a loaded product in the room the page gives it', async () => {
    const { ui, page } = mount(juniperShop(0));
    await page.open(MUG.id);
    ui.frame();
    const toggle = ui.getLayout(ui.getByRole('switch', { name: 'In the shop window' }));
    expect(toggle.y + toggle.height).toBeLessThanOrEqual(SIZE.height);
  });

  it('changes the toggle on the press and says it is saving until the shop answers', async () => {
    const shop = heldShop();
    const { ui, page } = mount(shop.api);
    const opened = page.open(MUG.id);
    shop.products[0].answer(MUG);
    await opened;
    ui.frame();

    const toggle = (): ReturnType<Rendered['getByRole']> => ui.getByRole('switch', { name: 'In the shop window' });
    expect(toggle()).toHaveSemantics({ states: [] });
    ui.fireEvent.click(toggle());
    ui.frame();
    expect(toggle()).toHaveSemantics({ states: ['checked'] });
    expect(ui.textOf()).toContain('Saving…');
    expect(shop.features).toEqual([expect.objectContaining({ id: MUG.id, featured: true })]);

    shop.features[0].answer(true);
    await settle(ui);
    expect(ui.textOf()).not.toContain('Saving…');
    expect(toggle()).toHaveSemantics({ states: ['checked'] });
  });

  it('puts the toggle back when the shop refuses the save', async () => {
    const shop = heldShop();
    const { ui, page } = mount(shop.api);
    const opened = page.open(MUG.id);
    shop.products[0].answer(MUG);
    await opened;
    ui.frame();

    ui.fireEvent.click(ui.getByRole('switch', { name: 'In the shop window' }));
    shop.features[0].answer(false);
    await settle(ui);

    expect(page.inWindow.value).toBe(false);
    expect(ui.getByRole('switch', { name: 'In the shop window' })).toHaveSemantics({ states: [] });
  });
});
