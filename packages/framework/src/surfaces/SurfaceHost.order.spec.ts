import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SurfaceHost } from './SurfaceHost';

/** An element that knows its place among its parent's children, which is all the host's order needs. */
class FakeElement {
  readonly style: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  parent: FakeHost | null = null;

  constructor(readonly name: string) {}

  get nextSibling(): FakeElement | null {
    const siblings = this.parent?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getContext(): null {
    return null;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
}

class FakeHost extends FakeElement {
  readonly children: FakeElement[] = [];

  insertBefore(child: FakeElement, before: FakeElement | null): void {
    const at = before === null ? this.children.length : this.children.indexOf(before);
    this.children.splice(at, 0, child);
    child.parent = this;
  }
}

describe('SurfaceHost canvases', () => {
  let made: number;

  beforeEach(() => {
    made = 0;
    vi.stubGlobal('document', { createElement: () => new FakeElement(`page canvas ${++made}`) });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves the app's canvas the host's first, the one that takes focus", () => {
    const host = new FakeHost('host');
    const before = new FakeElement('a node the page put first');
    const app = new FakeElement('the app');
    host.insertBefore(before, null);
    host.insertBefore(app, null);
    const surfaces = new SurfaceHost(host as unknown as HTMLElement, app as unknown as HTMLCanvasElement, () => {});
    expect(host.children.length).toBeGreaterThan(2);
    expect(host.children.slice(0, 2).map(child => child.name)).toEqual(['a node the page put first', 'the app']);
    for (const added of host.children.slice(2)) {
      expect(added.attributes.get('aria-hidden')).toBe('true');
    }
    surfaces.dispose();
  });
});
