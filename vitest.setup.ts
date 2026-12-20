// Specs that measure their own timing would be told about every slow task, so the suite watches none unless a
// spec turns them on (`watchSlowTasks`). Set before `gesso-core` first loads, which reads it once.
(globalThis as { __GESSO_SLOW_TASKS__?: boolean }).__GESSO_SLOW_TASKS__ = false;
// A build split over tasks on a slow machine would fail a spec that asserts in the same task; the staging spec turns it on.
(globalThis as { __GESSO_STAGED_BUILDS__?: boolean }).__GESSO_STAGED_BUILDS__ = false;

const { loadCanvas2DAfterFirstFrame } = await import('./packages/core/src/rendering/canvas2d/Canvas2DRenderer');

// A renderer loads its scroll layers and kept pixels after its first frame (`loadCanvas2DAfterFirstFrame`). Specs
// count on them from the first: loaded here, every renderer a spec makes has them from the start. A spec of the
// frames before they load imports the renderer afresh (`vi.resetModules`).
await loadCanvas2DAfterFirstFrame();
