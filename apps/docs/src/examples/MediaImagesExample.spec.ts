import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { MugGallery, PHOTOS, shopPhotoResolver } from './MediaImagesExample';

function mount(): { ui: Rendered; resolver: ReturnType<typeof shopPhotoResolver> } {
  const resolver = shopPhotoResolver();
  const ui = renderTest(createComponent(MugGallery, {}), { width: 360, height: 320, media: { resolver } });
  return { ui, resolver };
}

/**
 * The Images and the resolver page claims: every `Image` on one source
 * shares one fetch and one decode, a bound `src` is followed, and a
 * source already decoded is shown again without another fetch.
 */
describe('the docs images example', () => {
  it('fetches and decodes each source once, however many Images name it', async () => {
    const { ui, resolver } = mount();
    await ui.settle();

    // Four Images, three sources: the large photo and the first thumbnail share one.
    expect(resolver.fetches).toBe(PHOTOS.length);
    expect(resolver.decodes).toBe(PHOTOS.length);
  });

  it('follows a bound src, and shows a decoded source without fetching it again', async () => {
    const { ui, resolver } = mount();
    await ui.settle();

    ui.fireEvent.click(ui.getByRole('button', { name: PHOTOS[2].alt }));
    await ui.settle();

    expect(ui.getByRole('image', { name: PHOTOS[2].alt })).toBeDefined();
    expect(resolver.fetches).toBe(PHOTOS.length);
    expect(resolver.decodes).toBe(PHOTOS.length);
  });
});
