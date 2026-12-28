import {
  Box,
  Column,
  createElement,
  DefaultImageResolver,
  DefaultSvgResolver,
  imageSource,
  linearGradient,
  Paint,
  percent,
  radialGradient,
  Row,
  Text,
  transform,
  UiNodeType,
  type PaintBox,
  type PaintSurface,
  type UiChild
} from '../../packages/core/src/index.ts';

/**
 * What an exported drawing is compared with the screen on: each scene is
 * one thing the renderer draws that a file format says another way.
 *
 * Shapes and pictures here, and words only where a scene is about words:
 * text is set by another program in a file, and a shade in the edge of
 * every glyph would hide a shadow that is missing.
 */
export interface Scene {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly root: () => UiChild;
}

const WIDTH = 320;
const HEIGHT = 160;

/** A row of things on a page, spread out. */
function shelf(...children: UiChild[]): UiChild {
  return Row({ flex: 1, padding: 24, gap: 24, x: 'center', y: 'middle', backgroundColor: '#ffffff' }, ...children);
}

function paint(width: number, height: number, draw: (surface: PaintSurface, box: PaintBox) => void): UiChild {
  return Paint({ width, height, paint: { inputs: [], draw } });
}

const card = { width: 72, height: 72, borderRadius: 12, backgroundColor: '#f7f3ea' } as const;

/** A photograph of nothing: every pixel its own colour, so where each one lands shows. */
function photo(): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(96, 64);
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 12; x++) {
      ctx.fillStyle = `rgb(${x * 20}, ${y * 32}, ${(x * y * 3) % 256})`;
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  }
  return createImageBitmap(canvas as unknown as Blob);
}

/** An SVG file the drawing shows, which is drawn as its shapes: with a gradient, a clip and a fade of its own. */
const LEAF = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs>
    <linearGradient id="g" x2="0" y2="1"><stop stop-color="#8fc98f"/><stop offset="1" stop-color="#2a5a3a"/></linearGradient>
    <clipPath id="c"><circle cx="20" cy="20" r="18"/></clipPath>
  </defs>
  <g clip-path="url(#c)"><rect width="40" height="40" fill="url(#g)"/><path d="M0 40Q5 5 40 0L40 12Q15 20 10 40Z" fill="#fff" opacity="0.6"/></g>
</svg>`)}`;

const leaf = () =>
  imageSource({ resolver: new DefaultImageResolver(), vectors: new DefaultSvgResolver(), source: LEAF });

const scene = (name: string, root: () => UiChild): Scene => ({ name, width: WIDTH, height: HEIGHT, root });

export async function scenes(): Promise<Scene[]> {
  const image = await photo();
  return [
    scene('boxes and borders', () =>
      shelf(
        Box({ ...card, borderWidth: 1, borderColor: '#223270' }),
        Box({ ...card, borderRadius: { topLeft: 30, bottomRight: 20 }, borderWidth: 5, borderColor: '#aa3a2a' }),
        Box({
          ...card,
          borderRadius: 0,
          borderWidth: 3,
          borderColor: '#2a7a3a',
          backgroundColor: 'rgba(42,122,58,0.3)'
        })
      )
    ),
    scene('dashed borders', () =>
      shelf(
        Box({ ...card, borderWidth: 2, borderColor: '#223270', borderStyle: 'dashed' }),
        Box({ ...card, borderRadius: 0, borderWidth: 3, borderColor: '#223270', borderStyle: 'dashed' }),
        Box({ ...card, borderRadius: 36, borderWidth: 1, borderColor: '#223270', borderStyle: 'dashed' })
      )
    ),
    scene('gradients', () =>
      shelf(
        Box({ ...card, backgroundGradient: linearGradient(Math.PI / 4, [{ color: '#223270' }, { color: '#e8a33d' }]) }),
        Box({
          ...card,
          backgroundGradient: linearGradient(Math.PI / 2, [{ color: '#aa3a2a' }, { color: '#aa3a2a', opacity: 0 }])
        }),
        Box({ ...card, backgroundGradient: radialGradient([{ color: '#ffffff' }, { color: '#223270' }]) })
      )
    ),
    scene('shadows', () =>
      shelf(
        Box({
          ...card,
          boxShadows: [{ color: 'rgba(0,0,0,0.4)', offsetX: 0, offsetY: 6, blurRadius: 12, spreadRadius: 0 }]
        }),
        Box({
          ...card,
          backgroundColor: 'rgba(255,255,255,0.4)',
          boxShadows: [
            { color: '#aa3a2a', offsetX: 6, offsetY: 6, blurRadius: 0, spreadRadius: -2 },
            { color: '#223270', offsetX: 0, offsetY: 0, blurRadius: 4, spreadRadius: 4 }
          ]
        }),
        Box({
          ...card,
          boxShadows: [
            { color: 'rgba(0,0,0,0.5)', offsetX: 4, offsetY: 4, blurRadius: 8, spreadRadius: 2, inset: true }
          ]
        })
      )
    ),
    scene('opacity', () =>
      shelf(
        Box({ ...card, opacity: 0.5 }, Box({ width: 40, height: 40, margin: 16, backgroundColor: '#223270' })),
        Box({ ...card, opacity: 0.4, backgroundColor: '#aa3a2a' }),
        Box(
          { ...card, opacity: 0.6, transform: transform({ rotation: 0.4 }) },
          Box({ width: 50, height: 20, margin: 11, backgroundColor: '#2a7a3a', opacity: 0.5 })
        )
      )
    ),
    scene('transforms', () =>
      shelf(
        Box({ ...card, borderWidth: 2, borderColor: '#223270', transform: transform({ rotation: Math.PI / 6 }) }),
        Box(
          { ...card, borderWidth: 4, borderColor: '#223270', transform: transform({ scaleX: 0.5, scaleY: 1.2 }) },
          Box({ width: 30, height: 30, margin: 20, borderRadius: 15, borderWidth: 4, borderColor: '#aa3a2a' })
        ),
        Box({
          ...card,
          backgroundColor: '#e8a33d',
          transform: transform({ translateX: 10, translateY: -10, scaleX: -1 })
        })
      )
    ),
    scene('clips', () =>
      shelf(
        Box(
          { ...card, overflow: 'hidden', borderRadius: 36 },
          Box({ width: 72, height: 40, backgroundColor: '#223270' })
        ),
        Box(
          { ...card, overflow: 'hidden', borderWidth: 6, borderColor: '#aa3a2a' },
          Box(
            { width: 60, height: 60, overflow: 'hidden', borderRadius: 20 },
            Box({ width: 100, height: 100, backgroundColor: '#e8a33d' })
          )
        ),
        Box(
          { ...card, overflow: 'hidden', transform: transform({ rotation: 0.3 }) },
          Box({ width: 100, height: 30, backgroundColor: '#2a7a3a' })
        )
      )
    ),
    scene('blur and grey', () =>
      shelf(
        Box({ ...card, backgroundColor: '#223270', blur: 4 }),
        Box({ ...card, backgroundColor: '#aa3a2a', grayscale: 1 }),
        Box(
          { ...card, backgroundColor: '#e8a33d', grayscale: 0.5, opacity: 0.7 },
          Box({ width: 30, height: 30, margin: 21, backgroundColor: '#223270' })
        )
      )
    ),
    scene('pictures', () =>
      shelf(
        Box({ width: 96, height: 64, image }),
        Box({ width: 60, height: 60, borderRadius: 30, image, objectFit: 'cover' }),
        Box({
          width: 48,
          height: 72,
          image,
          objectFit: 'contain',
          opacity: 0.5,
          transform: transform({ rotation: 0.2 })
        })
      )
    ),
    scene('an SVG file', () =>
      shelf(
        ...[96, 48].map(size => createElement(UiNodeType.Paint, { width: size, height: size, modifiers: [leaf()] })),
        createElement(UiNodeType.Paint, { width: 60, height: 60, opacity: 0.5, modifiers: [leaf()] })
      )
    ),
    scene('painted lines', () =>
      shelf(
        paint(120, 100, surface => {
          surface.strokeColor('#223270');
          surface.lineWidth(6);
          surface.lineCap('round');
          surface.lineJoin('round');
          surface.beginPath();
          surface.moveTo(10, 80);
          surface.bezierCurveTo(30, -20, 60, 120, 110, 20);
          surface.stroke();
          surface.lineWidth(2);
          surface.lineCap('butt');
          surface.lineDash([8, 4, 2, 4], 3);
          surface.beginPath();
          surface.moveTo(10, 95);
          surface.lineTo(110, 95);
          surface.stroke();
        }),
        paint(120, 100, surface => {
          surface.strokeColor('#aa3a2a');
          surface.lineWidth(4);
          surface.save();
          surface.translate(60, 50);
          surface.scale(2, 0.8);
          surface.beginPath();
          surface.arc(0, 0, 25, 0, Math.PI * 1.5);
          surface.stroke();
          surface.restore();
          surface.lineJoin('miter');
          surface.beginPath();
          surface.moveTo(50, 70);
          surface.lineTo(60, 30);
          surface.lineTo(70, 70);
          surface.stroke();
        })
      )
    ),
    scene('painted shapes', () =>
      shelf(
        paint(90, 90, surface => {
          surface.fillColor('#223270');
          surface.beginPath();
          surface.path('M45 5 L70 85 L5 35 H85 L20 85 Z');
          surface.fill('evenodd');
        }),
        paint(90, 90, surface => {
          surface.save();
          surface.beginPath();
          surface.arc(45, 45, 40, 0, Math.PI * 2);
          surface.clip();
          surface.fillGradient(linearGradient(Math.PI, [{ color: '#e8a33d' }, { color: '#aa3a2a' }]), 0, 0, 90, 90);
          surface.beginPath();
          surface.rect(0, 0, 90, 90);
          surface.fill();
          surface.restore();
          surface.fillColor('#ffffff');
          surface.alpha(0.5);
          surface.beginPath();
          surface.roundRect(20, 30, 50, 30, 8);
          surface.fill();
        })
      )
    ),
    // Over a colour: a painter's blending is with its own drawing, and leaves what is under the node alone.
    scene('blending', () =>
      Row(
        { flex: 1, padding: 24, gap: 24, x: 'center', y: 'middle', backgroundColor: '#cfe3d4' },
        ...(['multiply', 'screen', 'difference', 'luminosity'] as const).map(mode =>
          paint(56, 90, surface => {
            surface.fillColor('#e8a33d');
            surface.beginPath();
            surface.rect(0, 0, 40, 60);
            surface.fill();
            surface.blend(mode);
            surface.fillColor('#3a6ea5');
            surface.beginPath();
            surface.rect(16, 30, 40, 60);
            surface.fill();
          })
        )
      )
    ),
    scene('masks', () =>
      shelf(
        ...(['luminance', 'alpha'] as const).map(mode =>
          paint(100, 90, surface => {
            surface.beginMaskedLayer(0, 0, 100, 90);
            surface.fillColor('#223270');
            surface.beginPath();
            surface.rect(0, 0, 100, 90);
            surface.fill();
            surface.fillColor('#e8a33d');
            surface.beginPath();
            surface.rect(0, 40, 100, 10);
            surface.fill();
            surface.layerMask(mode);
            surface.fillGradient(
              linearGradient(Math.PI / 2, [{ color: '#ffffff' }, { color: '#ffffff', opacity: 0 }]),
              0,
              0,
              100,
              90
            );
            surface.beginPath();
            surface.arc(50, 45, 42, 0, Math.PI * 2);
            surface.fill();
            surface.endMaskedLayer();
          })
        )
      )
    ),
    scene('a blurred painter', () =>
      shelf(
        paint(120, 100, surface => {
          surface.save();
          surface.blur(5);
          surface.fillColor('#aa3a2a');
          surface.beginPath();
          surface.rect(30, 30, 60, 40);
          surface.fill();
          surface.restore();
          surface.fillColor('#223270');
          surface.beginPath();
          surface.rect(50, 45, 20, 10);
          surface.fill();
        })
      )
    ),
    scene('words', () =>
      Column(
        { flex: 1, padding: 12, gap: 4, backgroundColor: '#ffffff' },
        Text({ text: 'Speckled mug, 32.00 AVATAR', fontSize: 20, color: '#223270' }),
        Text({ text: 'Spaced  out', fontSize: 14, letterSpacing: 3, fontWeight: 700 }),
        Text({ text: 'Underlined and wavy', fontSize: 14, textDecoration: 'underline', textDecorationStyle: 'wavy' }),
        Text({
          text: 'In its own shade',
          fontSize: 24,
          fontWeight: 700,
          textShadows: [{ color: 'rgba(170,58,42,0.8)', offsetX: 2, offsetY: 2, blurRadius: 3 }]
        }),
        Text({ text: 'שלום Fog bowl مرحبا', fontSize: 18, width: percent(100) })
      )
    )
  ];
}
