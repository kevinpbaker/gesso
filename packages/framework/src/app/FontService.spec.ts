import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearFontStacks, declaredFontMetrics, fontStackFor } from 'gesso-core/internal';

import { FontService, type FontFaceLike, type FontHost } from './FontService';

/** A face the fake host made, with what it was made from. */
interface CreatedFace {
  family: string;
  source: string | ArrayBuffer;
  descriptors: FontFaceDescriptors;
}

/** A font set that remembers what was added, with faces whose loads the test settles. */
function fakeHost(): FontHost & {
  added: FontFaceLike[];
  created: CreatedFace[];
  settle: (family: string, ok?: boolean) => void;
} {
  const added: FontFaceLike[] = [];
  const created: CreatedFace[] = [];
  const settlers = new Map<string, Array<(ok: boolean) => void>>();
  return {
    added,
    created,
    fonts: { add: face => added.push(face) },
    createFace: (family, source, descriptors) => {
      created.push({ family, source, descriptors });
      return {
        family,
        load: () =>
          new Promise((resolve, reject) => {
            const list = settlers.get(family) ?? [];
            list.push(ok => (ok ? resolve(undefined) : reject(new Error('no such font'))));
            settlers.set(family, list);
          })
      };
    },
    settle: (family, ok = true) => {
      for (const settle of settlers.get(family) ?? []) {
        settle(ok);
      }
      settlers.set(family, []);
    }
  };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('FontService', () => {
  afterEach(() => {
    clearFontStacks();
  });

  it("gives each face's declared ascent and descent to the face and to the layout", () => {
    const host = fakeHost();
    new FontService().declare(
      [
        {
          family: 'anton',
          faces: [
            {
              source: 'https://example.test/anton.woff2',
              weight: 400,
              ascentOverride: '140.4%',
              descentOverride: '32.6%'
            },
            { source: 'https://example.test/anton-bold.woff2', weight: 'bold' }
          ]
        }
      ],
      host
    );
    expect(host.created[0]!.descriptors).toMatchObject({
      weight: '400',
      ascentOverride: '140.4%',
      descentOverride: '32.6%'
    });
    expect(host.created[1]!.descriptors).not.toHaveProperty('ascentOverride');
    expect(declaredFontMetrics('anton', 400, 'normal', 40)).toEqual({ ascent: 56, descent: 13 });
    expect(declaredFontMetrics('anton', 700, 'normal', 40)).toBeUndefined();
  });

  it('adds the faces under their face family, and text names the family', async () => {
    const host = fakeHost();
    const service = new FontService();
    service.declare(
      [
        {
          family: 'poppins',
          faceFamily: 'poppins kit',
          fallback: ['Poppins', 'sans-serif'],
          faces: [{ source: 'https://example.test/p.woff2', weight: 400 }]
        }
      ],
      host
    );
    expect(host.created.map(each => each.family)).toEqual(['poppins kit']);
    expect(fontStackFor('poppins')).toBe('"poppins kit", Poppins, sans-serif');
    host.settle('poppins kit');
    await service.ready;
    expect(service.statusOf('poppins')).toBe('loaded');
  });

  it('registers the fallback stack at declaration, before anything loads', () => {
    const service = new FontService();
    service.declare(
      [{ family: 'Inter', faces: [{ source: 'https://x/inter.woff2' }], fallback: ['system-ui'] }],
      fakeHost()
    );
    expect(fontStackFor('Inter')).toBe('Inter, system-ui');
    expect(service.statusOf('Inter')).toBe('loading');
  });

  it('adds a face per declaration to the font set and reports the family loaded once all settle', async () => {
    const service = new FontService();
    const host = fakeHost();
    const changes: string[] = [];
    service.setListener(family => changes.push(family));
    service.declare(
      [
        {
          family: 'Inter',
          faces: [
            { source: 'https://x/inter-400.woff2', weight: 400 },
            { source: 'https://x/inter-700.woff2', weight: 700 }
          ]
        }
      ],
      host
    );
    expect(host.added).toHaveLength(2);
    host.settle('Inter');
    await service.ready;
    expect(service.statusOf('Inter')).toBe('loaded');
    // Once for the family, not once per face: each notice is a cold
    // layout of the whole tree.
    expect(changes).toEqual(['Inter']);
  });

  it('does not let a slow face hold the family back for longer than the wait', async () => {
    vi.useFakeTimers();
    try {
      const service = new FontService();
      const changes: string[] = [];
      service.setListener(family => changes.push(family));
      const fast = fakeHost();
      const slow = fakeHost();
      service.declare(
        [{ family: 'Inter', faces: [{ source: `https://x/fast-${Math.random()}.woff2`, weight: 400 }] }],
        fast
      );
      service.declare(
        [{ family: 'Inter', faces: [{ source: `https://x/slow-${Math.random()}.woff2`, style: 'italic' }] }],
        slow
      );

      fast.settle('Inter');
      await vi.advanceTimersByTimeAsync(0);
      expect(changes).toEqual([]);

      await vi.advanceTimersByTimeAsync(100);
      expect(changes).toEqual(['Inter']);

      slow.settle('Inter');
      await vi.advanceTimersByTimeAsync(0);
      expect(changes).toEqual(['Inter', 'Inter']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports error when a face fails and still settles', async () => {
    const service = new FontService();
    const host = fakeHost();
    service.declare([{ family: 'Broken', faces: [{ source: 'https://x/missing.woff2' }] }], host);
    host.settle('Broken', false);
    await service.ready;
    expect(service.statusOf('Broken')).toBe('error');
  });

  it('is unavailable, but still registers the stack, on a thread without a font set', () => {
    const service = new FontService();
    service.declare([{ family: 'Inter', faces: [{ source: 'https://x/inter.woff2' }] }], {
      fonts: undefined,
      createFace: () => {
        throw new Error('should not be called');
      }
    });
    expect(service.statusOf('Inter')).toBe('unavailable');
    expect(fontStackFor('Inter')).toBe('Inter, sans-serif');
    expect(service.statusOf('Other')).toBe('undeclared');
  });

  it('reuses one face for the same URL across services on a thread', () => {
    const host = fakeHost();
    const a = new FontService();
    const b = new FontService();
    const source = `https://x/shared-${Math.random()}.woff2`;
    a.declare([{ family: 'Shared', faces: [{ source }] }], host);
    b.declare([{ family: 'Shared', faces: [{ source }] }], host);
    expect(host.added[0]).toBe(host.added[1]);
  });

  it('stops notifying after dispose', async () => {
    const service = new FontService();
    const host = fakeHost();
    const changes: string[] = [];
    service.setListener(family => changes.push(family));
    service.declare([{ family: 'Late', faces: [{ source: 'https://x/late.woff2' }] }], host);
    service.dispose();
    host.settle('Late');
    await service.ready;
    await tick();
    expect(changes).toEqual([]);
  });

  describe('tabular figures', () => {
    it('makes no twin until tabular text names the family', () => {
      const host = fakeHost();
      new FontService().declare([{ family: 'Lazy', faces: [{ source: 'https://x/lazy.woff2' }] }], host);
      fontStackFor('Lazy');
      expect(host.created.map(face => face.family)).toEqual(['Lazy']);
    });

    it('adds each face again with tnum on, then bumps the stack and tells the runtime', async () => {
      const service = new FontService();
      const host = fakeHost();
      const changes: string[] = [];
      service.setListener(family => changes.push(family));
      service.declare(
        [
          {
            family: 'Count',
            faces: [
              { source: 'https://x/count-400.woff2', weight: 400 },
              { source: 'https://x/count-600.woff2', weight: 600, style: 'normal' }
            ],
            fallback: ['sans-serif']
          }
        ],
        host
      );
      host.settle('Count');
      await service.ready;
      expect(changes).toEqual(['Count']);

      expect(fontStackFor('Count', true)).toBe('"Count gesso-tnum", Count, sans-serif, gesso-reload-2');
      const twins = host.created.filter(face => face.family === 'Count gesso-tnum');
      expect(twins).toEqual([
        {
          family: 'Count gesso-tnum',
          source: 'url("https://x/count-400.woff2")',
          descriptors: { weight: '400', featureSettings: '"tnum"' }
        },
        {
          family: 'Count gesso-tnum',
          source: 'url("https://x/count-600.woff2")',
          descriptors: { weight: '600', style: 'normal', featureSettings: '"tnum"' }
        }
      ]);
      expect(host.added).toHaveLength(4);

      host.settle('Count gesso-tnum');
      await service.ready;
      // A new string, so a worker that resolved the list before the twin arrived resolves it again.
      expect(fontStackFor('Count', true)).toBe('"Count gesso-tnum", Count, sans-serif, gesso-reload-3');
      expect(changes).toEqual(['Count', 'Count']);
      // The family's own status is about its own faces.
      expect(service.statusOf('Count')).toBe('loaded');
    });

    it('leaves the family as it was when its twin fails', async () => {
      const service = new FontService();
      const host = fakeHost();
      const changes: string[] = [];
      service.setListener(family => changes.push(family));
      service.declare([{ family: 'Broken', faces: [{ source: 'https://x/broken.woff2' }] }], host);
      host.settle('Broken');
      await service.ready;
      fontStackFor('Broken', true);
      host.settle('Broken gesso-tnum', false);
      await service.ready;
      expect(changes).toEqual(['Broken']);
      expect(service.statusOf('Broken')).toBe('loaded');
    });

    it('has no twin on a thread without a font set', () => {
      new FontService().declare([{ family: 'Bare', faces: [{ source: 'https://x/bare.woff2' }] }], {
        fonts: undefined,
        createFace: () => {
          throw new Error('should not be called');
        }
      });
      expect(fontStackFor('Bare', true)).toBe('Bare, sans-serif');
    });
  });
});
