import { describe, expect, it } from 'vitest';

import { Column, Paint, ScrollView, paintPictures, type PaintSurface, type UiNode } from 'gesso-core';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * After a frame, in the gap before the next, the runtime has the
 * renderer make the pictures of painted nodes about to scroll into view
 * (`Canvas2DRenderer.prepareAhead`), so the frame one arrives in runs no
 * painter.
 */
describe('pictures made ahead of a scroll', () => {
  it('makes the picture of a painted node just below the view between frames', async () => {
    const painted: string[] = [];
    const nodes: UiNode[] = [];
    const row = (name: string) =>
      Paint({
        height: 200,
        flexShrink: 0,
        ref: (node: UiNode | null) => void (node !== null && nodes.push(node)),
        paint: {
          draw(surface: PaintSurface, box) {
            painted.push(name);
            surface.beginPath();
            surface.rect(0, 0, box.width, box.height);
            surface.fillColor('#336699');
            surface.fill();
          },
          inputs: [name]
        }
      });
    const { frame } = mountRuntime(
      ScrollView(
        { width: 400, height: 300 },
        Column({}, row('top'), row('next'), row('below'), row('far'), row('farther'))
      ),
      { width: 400, height: 300 }
    );
    frame(0);
    expect(painted).toEqual(['top', 'next']);

    // A slice of the background queue after the frame: at once when the
    // frame left time before the next would be due, else after that time.
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(painted).toEqual(['top', 'next', 'below', 'far']);
    expect(nodes.map(node => paintPictures.hasPicture(node))).toEqual([true, true, true, true, false]);
  });
});
