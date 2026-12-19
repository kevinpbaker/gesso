import { describe, expect, it, vi } from 'vitest';

import { IconRasterizer, type IconCanvas, type IconContext, type UiImage } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { portraitResolver, TeamPage } from './AvatarExample';

/**
 * What the avatar page claims, measured.
 *
 * Both media seams go in through the runtime's `media` option, exactly
 * as the page's worker entry declares the resolver with `useMedia`:
 * the tree is built inside the runtime's constructor, and an `Avatar`
 * with a `src` asks for its bitmap right then. The rasteriser records
 * what it was asked to draw rather than drawing it, because a glyph
 * has no text and no semantics record and the spec it asked for is the
 * only honest evidence that it is on the screen.
 */

/** A canvas that records what it was asked to fill. */
function recordingRasterizer(): { rasterizer: IconRasterizer; fills: string[] } {
  const fills: string[] = [];
  const createCanvas = (): IconCanvas => {
    const ctx: IconContext = {
      scale: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      fill: () => fills.push(ctx.fillStyle),
      stroke: () => {}
    };
    return {
      getContext2D: () => ctx,
      toBitmap: () => Promise.resolve({ width: 8, height: 8, close: vi.fn() } as unknown as UiImage)
    };
  };
  return { rasterizer: new IconRasterizer({ createCanvas }), fills };
}

const mount = () =>
  renderTest(createComponent(TeamPage, {}), {
    width: 340,
    height: 460,
    media: { resolver: portraitResolver(), rasterizer: recordingRasterizer().rasterizer }
  });

/**
 * The Avatar page claims: an avatar beside its name with `label=""` is
 * silent and one standing alone is an `image` named by the person; a
 * photo draws where there is one, a failed or missing photo falls to
 * the initials, and no name falls to the glyph; and every avatar stands
 * on the `placeholder` ground.
 */
describe('the docs avatar example', () => {
  it('announces the avatars that stand alone and none of the ones beside a name', async () => {
    const ui = mount();
    await ui.settle();

    expect(ui.getAllByRole('image').map(node => ui.getSemantics(node).label)).toEqual(['Anika Sharma', 'Sam Whitaker']);
    expect(ui.getByRole('image', { name: 'Anika Sharma' })).toHaveSemantics({ role: 'image' });
  });

  it('draws a photo where there is one, and initials where it is missing or fails', async () => {
    const ui = mount();
    await ui.settle();

    const photos = ui.allNodes().filter(node => node.properties.get('image') !== undefined);
    expect(photos).toHaveLength(2);
    // Ruth's photo failed and Sam has none: both fall to their initials.
    expect(ui.getByText('RA')).toBeDefined();
    expect(ui.getAllByText('SW')).toHaveLength(2);
    expect(ui.getByText('FC')).toBeDefined();
    expect(ui.queryByText('MV')).toBeNull();
  });

  it('gives every avatar the placeholder ground and no colour of its own', async () => {
    const ui = mount();
    await ui.settle();

    const grounds = ui
      .allNodes()
      .map(node => node.properties.get('backgroundColor'))
      .filter(value => value === 'placeholder');
    // One per avatar, counted once the photos have arrived.
    expect(grounds).toHaveLength(8);
  });

  it('draws the generic glyph for the avatar with no name', async () => {
    const ui = mount();
    await ui.settle();

    const glyphs = ui.allNodes().filter(node => node.properties.get('objectFit') === 'fill');
    expect(glyphs).toHaveLength(1);
  });
});
