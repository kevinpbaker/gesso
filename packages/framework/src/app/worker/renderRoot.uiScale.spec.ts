import { describe, expect, it, vi } from 'vitest';

import { Box, Column, Row, ScrollView, type CanvasHost } from 'gesso-core';
import { RenderWorkerApp } from './renderRoot';
import { createComponent } from '../../createComponent';
import type { ComponentContext, Inputs } from '../../FunctionComponent';
import { ShellService } from '../ShellService';
import type { RuntimeToShellMessage, ShellToRuntimeMessage } from './RenderWorkerProtocol';

/**
 * The UI scale across the worker's boundary: an app that asks for it is
 * laid out at the page's size over it and drawn at the page's pixels,
 * and the page hears and sends its own numbers throughout.
 */

function mockCanvas(): CanvasHost {
  const ctx: Record<string, unknown> = {};
  for (const method of [
    'save',
    'restore',
    'translate',
    'scale',
    'rotate',
    'setTransform',
    'clearRect',
    'fillRect',
    'strokeRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'arcTo',
    'closePath',
    'rect',
    'clip',
    'fill',
    'stroke',
    'fillText',
    'drawImage'
  ]) {
    ctx[method] = vi.fn();
  }
  ctx.measureText = vi.fn((text: string) => ({ width: String(text).length * 7 }));
  Object.assign(ctx, { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '14px sans-serif' });
  return { width: 0, height: 0, getContext: () => ctx as unknown as CanvasRenderingContext2D };
}

function fakeWorkerGlobal() {
  const sent: RuntimeToShellMessage[] = [];
  const host = {
    onmessage: null as ((event: MessageEvent<ShellToRuntimeMessage>) => void) | null,
    postMessage: (message: RuntimeToShellMessage) => sent.push(message),
    addEventListener: () => {}
  };
  const send = (message: ShellToRuntimeMessage): void =>
    host.onmessage?.({ data: message } as MessageEvent<ShellToRuntimeMessage>);
  return { host, sent, send };
}

const none = { shift: false, ctrl: false, alt: false, meta: false };

/** Two 100-wide boxes side by side; the scale the app asks for as it mounts, and a way to ask again. */
function mount(initial: number) {
  const pressed: string[] = [];
  const scales: number[] = [];
  let shell: ShellService | null = null;
  function App(_inputs: Inputs<{}>, ctx: ComponentContext) {
    shell = ctx.inject(ShellService);
    shell.setUiScale(initial);
    shell.uiScale.subscribe(scale => scales.push(scale));
    return Row(
      Box({ width: 100, height: 100, onClick: () => pressed.push('left') }),
      Box({ width: 100, height: 100, onClick: () => pressed.push('right') })
    );
  }
  const { host, sent, send } = fakeWorkerGlobal();
  const canvas = mockCanvas();
  new RenderWorkerApp(createComponent(App), host);
  send({ type: 'init', canvas: canvas as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 2 });
  const click = (x: number, y: number): void => {
    send({ type: 'pointerDown', x, y, buttons: 1, modifiers: none });
    send({ type: 'pointerUp', x, y, buttons: 0, modifiers: none });
  };
  return { canvas, sent, send, click, pressed, scales, shell: () => shell! };
}

describe('RenderWorkerApp UI scale', () => {
  it("lays out at a scale asked for as the app mounts, from its first frame, and draws at the page's pixels", () => {
    const { canvas, click, pressed, scales } = mount(2);
    // The backing store is the page's 400 × 300 at a ratio of 2, whatever the scale.
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
    expect(scales.at(-1)).toBe(2);
    // 250 on the page is 125 in the app: the right-hand box, drawn twice as large.
    click(250, 40);
    expect(pressed).toEqual(['right']);
  });

  it('answers a resize in the numbers the page sent, and keeps its scale through it', () => {
    const { canvas, sent, send } = mount(1.5);
    send({ type: 'resize', width: 600, height: 450, dpr: 1 });
    expect(sent.filter(m => m.type === 'resized')).toEqual([{ type: 'resized', width: 600, height: 450, dpr: 1 }]);
    expect([canvas.width, canvas.height]).toEqual([600, 450]);
  });

  it('lays out again when the scale changes, and the page hears nothing of it but its islands', () => {
    const { canvas, sent, click, pressed, shell } = mount(1);
    click(150, 40);
    expect(pressed).toEqual(['right']);

    const before = sent.length;
    shell().setUiScale(0.5);
    expect(shell().uiScale.value).toBe(0.5);
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
    expect(sent.slice(before).filter(m => m.type === 'resized' || m.type === 'surfaceCommand')).toEqual([]);
    expect(sent.slice(before).find(m => m.type === 'islands')).toEqual({ type: 'islands', update: { scale: 0.5 } });
    // At half, the left box is 50 page pixels wide: 75 is in the right one.
    click(75, 20);
    expect(pressed).toEqual(['right', 'right']);
  });

  it('draws a list the page scrolls at the new scale too, where it was scrolled to', () => {
    function App(_inputs: Inputs<{}>, ctx: ComponentContext) {
      shell = ctx.inject(ShellService);
      return ScrollView(
        { width: 200, height: 200, surface: 'rows' },
        Column({ width: 200, surfaceContent: true }, Box({ width: 200, height: 2000 }))
      );
    }
    let shell: ShellService | null = null;
    const { host, sent, send } = fakeWorkerGlobal();
    new RenderWorkerApp(createComponent(App), host);
    send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 2 });
    // Drawn at once, as the first frame here waits for the screen's.
    send({ type: 'resize', width: 400, height: 300, dpr: 2 });
    const commands = () =>
      sent.flatMap(m => (m.type === 'surfaceCommand' && m.command.id === 'rows' ? [m.command] : []));
    const seq = commands().reduce((last, each) => (each.kind === 'set' ? each.seq : last), 0);
    send({ type: 'surfaceCamera', id: 'rows', camera: { x: 0, y: -300, scale: 1 }, moving: false, seq });

    const before = commands().length;
    shell!.setUiScale(1.5);
    const after = commands().slice(before);
    // A page whose limits stay at 1 holds the camera there, whatever it is set to.
    expect(after.filter(each => each.kind === 'configure').at(-1)).toMatchObject({ minScale: 1.5, maxScale: 1.5 });
    expect(after.filter(each => each.kind === 'set').at(-1)).toMatchObject({ camera: { x: 0, y: -450, scale: 1.5 } });
  });
});
