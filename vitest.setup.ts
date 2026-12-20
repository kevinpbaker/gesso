import { loadCanvas2DAfterFirstFrame } from './packages/core/src/rendering/canvas2d/Canvas2DRenderer';

// A renderer loads its scroll layers and kept pixels after its first frame (`loadCanvas2DAfterFirstFrame`). Specs
// count on them from the first: loaded here, every renderer a spec makes has them from the start. A spec of the
// frames before they load imports the renderer afresh (`vi.resetModules`).
await loadCanvas2DAfterFirstFrame();
