import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import { Constraints } from '../layout/LayoutTypes';
import type { PaintSurface, UiPaint } from '../rendering/PaintSurface';
import { RenderHarness } from '../rendering/RenderTestUtils';
import { parseFont, splitFamilies } from './cssFont';
import { recordScene } from './recordScene';
import { writeSvg } from './svgWriter';
import { VectorCanvas, VectorContext } from './VectorContext';
import type { VectorGroupItem, VectorScene } from './VectorScene';

/**
 * What a drawing is written as. The pictures themselves are compared with
 * the canvas's in Chrome (`pnpm check:export`); this is that each thing a
 * tree draws has its own element, with what it needs said once.
 */

/** What is drawn on a context the size of a small page. */
function drawing(draw: (ctx: VectorContext) => void): VectorScene {
  const canvas = new VectorCanvas(100, 100, 1, null);
  draw(canvas.context);
  return { width: 100, height: 100, items: canvas.context.items };
}

const svgOf = (draw: (ctx: VectorContext) => void): string => writeSvg(drawing(draw));
const count = (text: string, part: string): number => text.split(part).length - 1;

describe('writeSvg', () => {
  it('keeps text as text, where it was drawn, in its font', () => {
    const svg = svgOf(ctx => {
      ctx.font = 'italic 600 14px "Fira Sans", system-ui';
      ctx.fillStyle = '#102030';
      ctx.translate(10, 0);
      ctx.fillText('Fish & chips <2>', 5, 20);
    });
    expect(svg).toContain(
      `<text x="15" y="20" font-family="'Fira Sans', system-ui" font-size="14" font-weight="600" font-style="italic" fill="#102030">Fish &amp; chips &lt;2&gt;</text>`
    );
  });

  it('writes a rectangle as one and a curve as a path, flattened into the page', () => {
    const svg = svgOf(ctx => {
      ctx.scale(2, 2);
      ctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
      ctx.fillRect(5, 10, 20, 10);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(10, 0);
      ctx.bezierCurveTo(10, 5, 5, 10, 0, 10);
      ctx.closePath();
      ctx.fill();
    });
    expect(svg).toContain('<rect x="10" y="20" width="40" height="20" fill="#ff0000" fill-opacity="0.5"/>');
    expect(svg).toContain('<path d="M0 0L20 0C20 10 10 20 0 20Z" fill="#ff0000" fill-opacity="0.5"/>');
  });

  it('puts neighbours under one clip in one group, and says the clip once', () => {
    const svg = svgOf(ctx => {
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(50, 50, 40, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillRect(0, i * 10, 100, 5);
        ctx.restore();
      }
      ctx.fillRect(0, 90, 100, 5);
    });
    expect(count(svg, '<clipPath')).toBe(1);
    expect(count(svg, '<g clip-path')).toBe(1);
    // The last is under no clip, so it comes after the group.
    expect(svg).toMatch(/<\/g><rect x="0" y="90"[^>]*\/><\/svg>\s*$/);
  });

  it('leaves out what nothing would show of', () => {
    const svg = svgOf(ctx => {
      ctx.fillRect(200, 0, 10, 10);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillRect(0, 0, 10, 10);
      // A clip to the whole page, or wider, cuts nothing.
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.rect(-10, -10, 200, 200);
      ctx.clip();
      ctx.fillRect(1, 1, 2, 2);
    });
    expect(count(svg, '<rect')).toBe(1);
    expect(svg).not.toContain('clip');
  });

  it('draws a shadow as the shape again, moved and blurred, beneath it', () => {
    const svg = svgOf(ctx => {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#fff';
      ctx.fillRect(20, 20, 30, 30);
    });
    // A canvas's blur of 8 is a deviation of 4.
    expect(svg).toContain('<feGaussianBlur stdDeviation="4"/>');
    expect(svg).toMatch(/<g filter="url\(#g1\)"><rect x="20" y="23"[^>]*fill-opacity="0.4"\/><\/g><rect x="20" y="20"/);
  });

  it('nests what was drawn on a layer of its own, and fades it as one', () => {
    const svg = svgOf(ctx => {
      const layer = new VectorCanvas(50, 50, 1, null);
      layer.context.fillRect(0, 0, 10, 10);
      layer.context.fillRect(5, 5, 10, 10);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(layer.host as unknown as ImageBitmap, 20, 20, 50, 50);
    });
    expect(svg).toMatch(/<g transform="translate\(20 20\)" opacity="0.5"><rect[^>]*\/><rect[^>]*\/><\/g>/);
  });

  it('cuts what was drawn on a layer to its edge, before any blur of it', () => {
    const svg = svgOf(ctx => {
      const layer = new VectorCanvas(20, 20, 1, null);
      layer.context.fillRect(10, 10, 40, 5);
      ctx.filter = 'blur(2px)';
      ctx.drawImage(layer.host as unknown as ImageBitmap, 30, 30, 20, 20);
    });
    expect(svg).toContain('<clipPath id="g1"><rect x="0" y="0" width="20" height="20"/></clipPath>');
    expect(svg).toMatch(/<g filter="[^"]*"><g transform="translate\(30 30\)"><g clip-path="url\(#g1\)"><rect/);
  });

  it('places a right-to-left run by its middle, which no program reads two ways', () => {
    const svg = svgOf(ctx => {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = '10px sans-serif';
      ctx.fillText('שלום', 90, 20);
    });
    expect(svg).toContain('text-anchor="middle"');
    expect(svg).toContain('direction="rtl"');
  });

  it('drops the characters XML cannot hold', () => {
    const svg = svgOf(ctx => ctx.fillText('a\u0000b\u000b\ud800c', 0, 20));
    expect(svg).toContain('>ab\ufffdc</text>');
  });

  it('names the drawing for a screen reader', () => {
    expect(
      writeSvg(
        drawing(() => {}),
        { title: 'Floor "plan" & notes' }
      )
    ).toMatch(/role="img"><title>Floor "plan" &amp; notes<\/title>/);
  });

  it('draws the arcs a canvas does, the short way and the whole circle', () => {
    const [half, whole] = [
      drawing(ctx => {
        ctx.beginPath();
        ctx.arc(50, 50, 10, 0, Math.PI, true);
        ctx.fill();
      }),
      drawing(ctx => {
        ctx.beginPath();
        ctx.arc(50, 50, 10, 0, Math.PI * 4);
        ctx.fill();
      })
    ];
    // Anticlockwise from the right is over the top.
    expect(half.items[0]!.bounds.bottom).toBeCloseTo(50);
    expect(half.items[0]!.bounds.top).toBeCloseTo(40);
    expect(whole.items[0]!.bounds).toEqual({ left: 40, top: 40, right: 60, bottom: 60 });
  });
});

describe('recordScene', () => {
  it('records a part of a tree as if it were the whole, and leaves the tree as it was', () => {
    const h = new RenderHarness();
    const root = h.createNode('page', UiNodeType.Column);
    const above = h.createNode('above', UiNodeType.Box);
    above.setProperty('height', 40);
    above.setProperty('backgroundColor', '#ff0000');
    const card = h.createNode('card', UiNodeType.Box);
    card.setProperty('height', 60);
    card.setProperty('backgroundColor', '#00ff00');
    h.append(root, above, card);
    h.layout(root, Constraints.tight(200, 300));

    const scene = recordScene(card, h.engine, h.measurer, { gauge: null });
    expect([scene.width, scene.height]).toEqual([200, 60]);
    expect(scene.items.map(item => item.bounds)).toEqual([{ left: 0, top: 0, right: 200, bottom: 60 }]);
    // Nothing of it reached the canvas the screen is drawn on.
    expect(h.context.calls).toEqual([]);
  });

  it("records a painter's own calls, blend modes and masks among them", () => {
    const h = new RenderHarness();
    const paint: UiPaint = {
      inputs: [],
      draw(surface: PaintSurface) {
        surface.beginMaskedLayer(0, 0, 40, 40);
        surface.beginPath();
        surface.rect(0, 0, 40, 40);
        surface.fillColor('#ff0000');
        surface.fill();
        surface.layerMask();
        surface.beginPath();
        surface.arc(20, 20, 20, 0, Math.PI * 2);
        surface.fillColor('#ffffff');
        surface.fill();
        surface.endMaskedLayer();
        surface.blend('multiply');
        surface.beginPath();
        surface.moveTo(0, 0);
        surface.lineTo(40, 40);
        surface.strokeColor('#0000ff');
        surface.lineWidth(3);
        surface.stroke();
      }
    };
    const root = h.createNode('page', UiNodeType.Column);
    root.setProperty('padding', 30);
    const node = h.createNode('painted', UiNodeType.Paint);
    node.setProperty('width', 40);
    node.setProperty('height', 40);
    node.setProperty('paint', paint);
    h.append(root, node);
    h.layout(root, Constraints.tight(200, 200));

    const scene = recordScene(root, h.engine, h.measurer, { gauge: null });
    const [picture] = scene.items as VectorGroupItem[];
    // Inside a clip at the painter's edge, which the line's pointed ends could reach past.
    const [masked, line] = (picture!.items[0] as VectorGroupItem).items;
    expect(masked).toMatchObject({
      kind: 'group',
      items: [{ kind: 'group', mask: { mode: 'luminance', width: 40, height: 40 } }]
    });
    expect(line).toMatchObject({ kind: 'path', blend: 'multiply', stroke: { width: 3 } });
    // It blends with the painter's own drawing, as on the screen, and not with the page under it.
    expect(picture).toMatchObject({ kind: 'group', blend: 'normal' });
    const svg = writeSvg(scene);
    expect(svg).toContain('<mask ');
    expect(svg).toContain('mix-blend-mode:multiply');
    expect(svg).toContain('isolation:isolate');
  });
});

describe('parseFont', () => {
  it("reads a canvas font back, less the runtime's own names in it", () => {
    expect(parseFont('italic small-caps 700 12.5px "A, B", gesso-reload-3, sans-serif')).toMatchObject({
      slant: 'italic',
      smallCaps: true,
      weight: '700',
      size: 12.5,
      family: '"A, B", sans-serif'
    });
    expect(splitFamilies(`"A, B" , 'C D',serif`)).toEqual(['"A, B"', "'C D'", 'serif']);
  });
});
