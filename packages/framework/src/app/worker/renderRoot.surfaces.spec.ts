import { describe, expect, it, vi } from 'vitest';

import { Column, ScrollView, Box, type CanvasHost } from 'gesso-core';
import { createComponent } from '../../createComponent';
import { RenderWorkerApp } from './renderRoot';
import type { ShellToRuntimeMessage } from './RenderWorkerProtocol';

function mockCanvas(): CanvasHost {
  const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * 7 }) } as Record<string, unknown>, {
    get: (target, key) => target[key as string] ?? vi.fn()
  });
  return {
    width: 400,
    height: 300,
    getContext: () => ctx as unknown as CanvasRenderingContext2D
  };
}

/** The kinds of message the worker posted to the page, once it has drawn. */
async function posted(surfaces: boolean | undefined): Promise<Set<string>> {
  const kinds = new Set<string>();
  const host = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    postMessage: (message: { type: string }) => kinds.add(message.type),
    addEventListener: () => {}
  };
  // A list taller than the page, so its view has somewhere to scroll and the page would scroll it.
  new RenderWorkerApp(
    createComponent(() =>
      ScrollView({ width: 400, height: 300 }, Column({}, ...Array.from({ length: 20 }, () => Box({ height: 50 }))))
    ),
    host as never
  );
  const init: ShellToRuntimeMessage = {
    type: 'init',
    canvas: mockCanvas() as unknown as OffscreenCanvas,
    width: 400,
    height: 300,
    dpr: 1,
    ...(surfaces === undefined ? {} : { surfaces })
  };
  host.onmessage?.({ data: init });
  await vi.waitFor(() => expect([...kinds]).toContain('frame'));
  // A frame or two more, for a surface opened on the second.
  await new Promise(resolve => setTimeout(resolve, 100));
  return kinds;
}

describe('a page that cannot show surfaces', () => {
  it('is sent none, so a scroll view the page would scroll is drawn on the canvas instead', async () => {
    expect(await posted(undefined)).toContain('surfaces');
    expect(await posted(false)).not.toContain('surfaces');
  });
});
