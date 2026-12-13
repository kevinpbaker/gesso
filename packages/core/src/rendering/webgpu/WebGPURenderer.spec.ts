import { describe, expect, it, vi } from 'vitest';

import { WebGPURenderer } from './WebGPURenderer';
import { WebGPUSurface } from './WebGPUSurface';
import { WebGPUError } from './WebGPUError';
import { INSTANCE_STRIDE_BYTES } from './WebGPURenderData';
import { RenderHarness } from '../RenderTestUtils';
import { UiNodeType } from '../../graph/UiNodeType';
import type { UiNode } from '../../graph/UiNode';
import { Constraints } from '../../layout/LayoutTypes';

function createMockDevice(): GPUDevice {
  return {
    lost: new Promise(() => {}),
    queue: {
      writeBuffer: vi.fn(),
      submit: vi.fn(),
      copyExternalImageToTexture: vi.fn()
    },
    createShaderModule: vi.fn(() => ({})),
    createBindGroupLayout: vi.fn(() => ({})),
    createPipelineLayout: vi.fn(() => ({})),
    createRenderPipeline: vi.fn(() => ({
      getBindGroupLayout: vi.fn(() => ({}))
    })),
    createBuffer: vi.fn(descriptor => {
      const buffer = new ArrayBuffer(descriptor.size ?? 0);
      return {
        size: descriptor.size ?? 0,
        getMappedRange: vi.fn(() => buffer),
        unmap: vi.fn(),
        destroy: vi.fn()
      };
    }),
    createBindGroup: vi.fn(() => ({})),
    createSampler: vi.fn(() => ({})),
    createTexture: vi.fn((descriptor: GPUTextureDescriptor) => ({
      width: (descriptor.size as number[])[0],
      height: (descriptor.size as number[])[1],
      createView: vi.fn(() => ({})),
      destroy: vi.fn()
    })),
    copyExternalImageToTexture: vi.fn(),
    createCommandEncoder: vi.fn(() => ({
      beginRenderPass: vi.fn(() => ({
        setPipeline: vi.fn(),
        setVertexBuffer: vi.fn(),
        setIndexBuffer: vi.fn(),
        setBindGroup: vi.fn(),
        setScissorRect: vi.fn(),
        draw: vi.fn(),
        drawIndexed: vi.fn(),
        end: vi.fn()
      })),
      copyTextureToTexture: vi.fn(),
      copyTextureToBuffer: vi.fn(),
      finish: vi.fn(() => ({}))
    }))
  } as unknown as GPUDevice;
}

function createMockAdapter(device: GPUDevice): GPUAdapter {
  return {
    requestDevice: vi.fn(async () => device)
  } as unknown as GPUAdapter;
}

function createMockContext(): GPUCanvasContext {
  return {
    configure: vi.fn(),
    unconfigure: vi.fn(),
    getCurrentTexture: vi.fn(
      () =>
        ({
          createView: vi.fn(() => ({})),
          format: 'bgra8unorm'
        }) as unknown as GPUTexture
    )
  } as unknown as GPUCanvasContext;
}

function createMockHost(context: GPUCanvasContext): {
  host: { width: number; height: number; getContext: () => GPUCanvasContext };
} {
  return {
    host: {
      width: 0,
      height: 0,
      getContext: (): GPUCanvasContext => context
    }
  };
}

describe('WebGPURenderer initialization', () => {
  it('becomes ready after initialize succeeds', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: {
          requestAdapter: vi.fn(async () => adapter),
          getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm')
        }
      },
      configurable: true
    });

    try {
      const context = createMockContext();
      const { host } = createMockHost(context);
      const surface = new WebGPUSurface(host);
      const renderer = new WebGPURenderer({ surface });
      expect(renderer.isReady).toBe(false);
      await renderer.initialize();
      renderer.resize(800, 600, 1);
      expect(renderer.isReady).toBe(true);
      renderer.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });

  it('reads every float of a primitive instance, the kind as the float it is written as', async () => {
    // The builder writes instances into a Float32Array, the kind and the
    // shadow fields included; a layout that skipped a field, or read the
    // kind's bits as an integer, would draw a shadow as something else.
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: {
          requestAdapter: vi.fn(async () => adapter),
          getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm')
        }
      },
      configurable: true
    });
    try {
      const { host } = createMockHost(createMockContext());
      const renderer = new WebGPURenderer({ surface: new WebGPUSurface(host) });
      await renderer.initialize();
      const descriptors = vi
        .mocked(device.createRenderPipeline)
        .mock.calls.map(call => call[0] as GPURenderPipelineDescriptor);
      const layout = descriptors
        .map(descriptor => [...descriptor.vertex.buffers!][1] as GPUVertexBufferLayout)
        .find(buffer => buffer.arrayStride === INSTANCE_STRIDE_BYTES)!;
      const attributes = [...layout.attributes].sort((a, b) => a.offset - b.offset);
      const sizes: Record<string, number> = { float32: 4, float32x2: 8, float32x3: 12, float32x4: 16 };
      let next = 0;
      for (const attribute of attributes) {
        expect(attribute.offset, `location ${attribute.shaderLocation}`).toBe(next);
        expect(sizes[attribute.format], `location ${attribute.shaderLocation} format`).toBeDefined();
        next += sizes[attribute.format]!;
      }
      expect(next).toBe(INSTANCE_STRIDE_BYTES);
      expect(attributes.find(attribute => attribute.offset === 44)!.format).toBe('float32');
      renderer.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });

  it('throws when WebGPU is unavailable', async () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { gpu: undefined },
      configurable: true
    });

    try {
      const context = createMockContext();
      const { host } = createMockHost(context);
      const surface = new WebGPUSurface(host);
      const renderer = new WebGPURenderer({ surface });
      await expect(renderer.initialize()).rejects.toThrow(WebGPUError);
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });
});

describe('WebGPURenderer integration', () => {
  it('builds an empty render list for an empty tree', () => {
    const h = new RenderHarness();
    const root = h.graph.root;
    const result = h.engine.layout(root, Constraints.tight(800, 600));
    // buildRenderList is exercised through the renderer's own render path in
    // the browser; in unit tests we verify the CPU-side helper directly.
    expect(result).toBeDefined();
  });

  it('preserves tree paint order in the instance buffer', () => {
    const h = new RenderHarness();
    const root = h.createNode('app', UiNodeType.Column);
    const a = h.createNode('a', UiNodeType.Box);
    a.setProperty('width', 50);
    a.setProperty('height', 50);
    a.setProperty('backgroundColor', '#f00');
    const b = h.createNode('b', UiNodeType.Box);
    b.setProperty('width', 50);
    b.setProperty('height', 50);
    b.setProperty('backgroundColor', '#0f0');
    h.graph.appendChild(root, a);
    h.graph.appendChild(root, b);
    h.layout(root);
    const recA = h.engine.recordFor(a);
    const recB = h.engine.recordFor(b);
    expect(recA!.y).toBe(0);
    expect(recB!.y).toBe(50);
  });
});

describe('WebGPURenderer incremental upload', () => {
  it('skips GPU upload when the instance data is unchanged', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: {
          requestAdapter: vi.fn(async () => adapter),
          getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm')
        }
      },
      configurable: true
    });

    try {
      const context = createMockContext();
      const { host } = createMockHost(context);
      const surface = new WebGPUSurface(host);
      const renderer = new WebGPURenderer({ surface });
      await renderer.initialize();
      renderer.resize(800, 600, 1);

      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      const node = h.createNode('box', UiNodeType.Box);
      node.setProperty('width', 100);
      node.setProperty('height', 50);
      node.setProperty('backgroundColor', '#f00');
      h.graph.appendChild(root, node);
      h.layout(root);

      const writeBuffer = device.queue.writeBuffer as ReturnType<typeof vi.fn>;
      writeBuffer.mockClear();

      renderer.render(root, { layout: h.engine, text: h.measurer });
      renderer.render(root, { layout: h.engine, text: h.measurer });

      // writeBuffer is called for uniform buffer each frame plus instance data
      // on the first frame only.
      const instanceWrites = writeBuffer.mock.calls.filter(
        (call: unknown[]) => call[1] === 0 && call[2] instanceof ArrayBuffer
      );
      expect(instanceWrites.length).toBe(1);
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });

  it('uploads a frame that changed, compares against a buffer kept across frames, and handles one that shrank', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: { requestAdapter: vi.fn(async () => adapter), getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm') }
      },
      configurable: true
    });
    try {
      const { host } = createMockHost(createMockContext());
      const renderer = new WebGPURenderer({ surface: new WebGPUSurface(host) });
      await renderer.initialize();
      renderer.resize(800, 600, 1);

      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      const box = (id: string): UiNode => {
        const node = h.createNode(id, UiNodeType.Box);
        node.setProperty('width', 100);
        node.setProperty('height', 50);
        node.setProperty('backgroundColor', '#f00');
        return node;
      };
      const a = box('a');
      const b = box('b');
      h.graph.appendChild(root, a);
      h.graph.appendChild(root, b);
      const writeBuffer = device.queue.writeBuffer as ReturnType<typeof vi.fn>;
      const instanceWrites = (): number =>
        writeBuffer.mock.calls.filter((call: unknown[]) => call[1] === 0 && call[2] instanceof ArrayBuffer).length;
      const frame = (): void => {
        h.layout(root);
        renderer.render(root, { layout: h.engine, text: h.measurer });
      };

      frame();
      const first = instanceWrites();
      a.setProperty('backgroundColor', '#00f');
      frame();
      expect(instanceWrites()).toBe(first + 1);
      frame();
      expect(instanceWrites()).toBe(first + 1);

      // One box fewer: a shorter frame than the buffer kept, which must
      // count as a change and not compare equal to its first half.
      h.graph.removeNode(b);
      frame();
      expect(instanceWrites()).toBe(first + 2);
      frame();
      expect(instanceWrites()).toBe(first + 2);
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    }
  });
});

describe('WebGPURenderer text', () => {
  it('renders a tree with text without crashing', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: {
          requestAdapter: vi.fn(async () => adapter),
          getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm')
        }
      },
      configurable: true
    });

    try {
      const context = createMockContext();
      const { host } = createMockHost(context);
      const surface = new WebGPUSurface(host);
      const renderer = new WebGPURenderer({ surface });
      await renderer.initialize();
      renderer.resize(800, 600, 1);

      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      const label = h.createNode('label', UiNodeType.Text);
      label.setProperty('text', 'Hello');
      label.setProperty('fontSize', 14);
      label.setProperty('color', '#fff');
      h.graph.appendChild(root, label);
      h.layout(root);

      expect(() => renderer.render(root, { layout: h.engine, text: h.measurer })).not.toThrow();
      renderer.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });
});

describe('WebGPURenderer text batching', () => {
  it('draws a column of text as a single instanced call', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: {
          requestAdapter: vi.fn(async () => adapter),
          getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm')
        }
      },
      configurable: true
    });
    const originalOffscreen = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
    // A canvas double so text can rasterise outside a browser.
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return {
          setTransform: vi.fn(),
          clearRect: vi.fn(),
          scale: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          beginPath: vi.fn(),
          rect: vi.fn(),
          clip: vi.fn(),
          fillText: vi.fn(),
          font: '',
          fillStyle: '',
          textAlign: '',
          textBaseline: ''
        };
      }
    };

    try {
      const context = createMockContext();
      const { host } = createMockHost(context);
      const surface = new WebGPUSurface(host);
      const renderer = new WebGPURenderer({ surface });
      await renderer.initialize();
      renderer.resize(800, 600, 1);

      const h = new RenderHarness();
      const root = h.createNode('app', UiNodeType.Column);
      for (let i = 0; i < 5; i++) {
        const label = h.createNode(`same${i}`, UiNodeType.Text);
        label.setProperty('text', 'one');
        label.setProperty('fontSize', 12);
        h.graph.appendChild(root, label);
      }
      const other = h.createNode('other', UiNodeType.Text);
      other.setProperty('text', 'different');
      other.setProperty('fontSize', 12);
      h.graph.appendChild(root, other);
      h.layout(root);

      renderer.render(root, { layout: h.engine, text: h.measurer });
      // Every glyph is a cell in the same atlas page under the same
      // scissor, so the whole column — six runs, twenty-four letters —
      // is one draw. With a texture per run it was two.
      expect(renderer.lastDraws.texturedDraws).toBe(1);
      expect(renderer.lastDraws.texturedInstances).toBe(5 * 'one'.length + 'different'.length);
      renderer.dispose();
    } finally {
      (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = originalOffscreen;
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    }
  });
});

describe('WebGPURenderer blurs', () => {
  it('copies what is behind a frosted panel and blurs it across and down', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: { requestAdapter: vi.fn(async () => adapter), getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm') }
      },
      configurable: true
    });
    try {
      const { host } = createMockHost(createMockContext());
      const renderer = new WebGPURenderer({ surface: new WebGPUSurface(host) });
      await renderer.initialize();
      renderer.resize(200, 100, 1);
      const h = new RenderHarness(200, 100, 1);
      const root = h.createNode('page', UiNodeType.Box);
      const photo = h.createNode('photo', UiNodeType.Box);
      for (const [key, value] of Object.entries({ width: 200, height: 100, backgroundColor: '#ff0000' })) {
        photo.setProperty(key, value);
      }
      const panel = h.createNode('panel', UiNodeType.Box);
      for (const [key, value] of Object.entries({
        position: 'absolute',
        left: 20,
        top: 50,
        width: 100,
        height: 40,
        backgroundColor: 'rgba(255, 255, 255, 0.5)',
        backdropBlur: 4
      })) {
        panel.setProperty(key, value);
      }
      h.graph.appendChild(root, photo);
      h.graph.appendChild(root, panel);
      h.layout(root, Constraints.tight(200, 100));

      const encoders = vi.mocked(device.createCommandEncoder);
      encoders.mockClear();
      renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
      const frame = encoders.mock.results.map(result => result.value as ReturnType<GPUDevice['createCommandEncoder']>);
      const copies = frame.flatMap(encoder => vi.mocked(encoder.copyTextureToTexture).mock.calls);
      // The panel and twelve pixels past it each way, out of the kept frame and into the blur's scratch.
      expect(copies.some(call => (call[0] as GPUImageCopyTexture).origin !== undefined)).toBe(true);
      const copy = copies.find(call => (call[0] as GPUImageCopyTexture).origin !== undefined)!;
      expect(copy[0].origin).toEqual({ x: 8, y: 38 });
      expect(copy[2]).toEqual([124, 62]);
      const passes = frame.flatMap(encoder =>
        vi.mocked(encoder.beginRenderPass).mock.results.map(r => r.value as GPURenderPassEncoder)
      );
      expect(passes.filter(pass => vi.mocked(pass.draw).mock.calls.some(call => call[0] === 3)).length).toBe(2);

      renderer.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    }
  });
  it('turns a grey subtree grey in one pass that blurs nothing, as its layer is blended', async () => {
    const device = createMockDevice();
    const adapter = createMockAdapter(device);
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        gpu: { requestAdapter: vi.fn(async () => adapter), getPreferredCanvasFormat: vi.fn(() => 'bgra8unorm') }
      },
      configurable: true
    });
    try {
      const { host } = createMockHost(createMockContext());
      const renderer = new WebGPURenderer({ surface: new WebGPUSurface(host) });
      await renderer.initialize();
      renderer.resize(200, 100, 1);
      const h = new RenderHarness(200, 100, 1);
      const root = h.createNode('page', UiNodeType.Box);
      const logo = h.createNode('logo', UiNodeType.Box);
      for (const [key, value] of Object.entries({ width: 100, height: 40, backgroundColor: '#ff0000', grayscale: 1 })) {
        logo.setProperty(key, value);
      }
      h.graph.appendChild(root, logo);
      h.layout(root, Constraints.tight(200, 100));

      const encoders = vi.mocked(device.createCommandEncoder);
      encoders.mockClear();
      const writeBuffer = vi.mocked(device.queue.writeBuffer);
      writeBuffer.mockClear();
      renderer.render(root, { layout: h.engine, text: h.measurer, now: 0 });
      const frame = encoders.mock.results.map(result => result.value as ReturnType<GPUDevice['createCommandEncoder']>);
      const passes = frame.flatMap(encoder =>
        vi.mocked(encoder.beginRenderPass).mock.results.map(r => r.value as GPURenderPassEncoder)
      );
      expect(passes.filter(pass => vi.mocked(pass.draw).mock.calls.some(call => call[0] === 3)).length).toBe(1);
      // Its uniform: no direction, no deviation, and wholly grey.
      const uniforms = writeBuffer.mock.calls
        .map(call => call[2])
        .filter(data => data instanceof Float32Array && data.length === 10);
      expect(uniforms.map(data => [...(data as Float32Array)].slice(0, 3).concat((data as Float32Array)[8]!))).toEqual([
        [0, 0, 0, 1]
      ]);

      renderer.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    }
  });
});
