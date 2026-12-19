import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { photoResolver, ProductPhotos } from './ImageExample';

// The resolver goes in through the `media` option, exactly as the
// page's worker entry declares it with `useMedia`.
const mount = () =>
  renderTest(createComponent(ProductPhotos, {}), { width: 340, height: 340, media: { resolver: photoResolver() } });

/**
 * The Image page claims: a picture is an `image` named by `alt`; two
 * pictures of one source share one decode; `objectFit` decides how the
 * bitmap meets its box; the box is tinted until the bitmap arrives;
 * and a picture that fails keeps the tint and reports through
 * `onState`, so the app can say so.
 */
describe('the docs image example', () => {
  it('names each picture by its alt', async () => {
    const ui = mount();
    await ui.settle();

    expect(ui.getAllByRole('image')).toHaveLength(4);
    expect(ui.getByRole('image', { name: 'Fog bowl' })).toHaveSemantics({ role: 'image', name: 'Fog bowl' });
  });

  it('shares one decoded bitmap between two pictures of one source', async () => {
    const ui = mount();
    const tile = ui.getByRole('image', { name: 'Fog bowl' });

    expect(tile.properties.get('image')).toBeUndefined();
    await ui.settle();

    const bitmap = tile.properties.get('image');
    expect(bitmap).toBeDefined();
    expect(ui.getByRole('image', { name: 'Fog bowl, the whole photo' }).properties.get('image')).toBe(bitmap);
  });

  it('crops a tile to fill it, and fits the large photo whole', () => {
    const ui = mount();

    expect(ui.getByRole('image', { name: 'Fog bowl' }).properties.get('objectFit')).toBe('cover');
    expect(ui.getByRole('image', { name: 'Fog bowl, the whole photo' }).properties.get('objectFit')).toBe('contain');
  });

  it('tints the box until the photo arrives, and keeps the tint when it fails', async () => {
    const ui = mount();
    const mug = ui.getByRole('image', { name: 'Speckled mug' });
    const planter = ui.getByRole('image', { name: 'Moss planter' });

    expect(mug.properties.get('backgroundColor')).toBe('controlBackground');
    expect(ui.queryByText('No photo yet')).toBeNull();

    await ui.settle();

    expect(mug.properties.get('backgroundColor')).toBeUndefined();
    expect(planter.properties.get('image')).toBeUndefined();
    expect(planter.properties.get('backgroundColor')).toBe('controlBackground');
    expect(ui.getByText('No photo yet')).toBeDefined();
  });
});
