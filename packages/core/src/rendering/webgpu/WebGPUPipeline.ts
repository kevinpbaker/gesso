import { WebGPUError } from './WebGPUError';
import { PRIMITIVE_SHADER, TEXTURED_SHADER, VIEW_UNIFORM_FLOATS } from './WebGPUShader';
import { INSTANCE_STRIDE_BYTES, TEXTURED_STRIDE_BYTES } from './WebGPURenderData';

export interface PrimitivePipeline {
  pipeline: GPURenderPipeline;
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexCount: number;
  uniformBuffer: GPUBuffer;
  uniformBindGroup: GPUBindGroup;
  uniformLayout: GPUBindGroupLayout;
}

/**
 * The bind group layout for what the whole frame shares (group 1): the
 * clip chain and the frame's gradients, one bind group for the pass.
 *
 * Both are read-only storage rather than uniforms because both are
 * variable-length per frame, and both live in group 1 rather than in a
 * group of their own because a second bind group would be a second
 * `setBindGroup` per pipeline switch for data neither pipeline changes.
 * The textured pipeline never samples the gradients; a bind group
 * layout may declare more than a shader uses.
 */
export function createFrameBindGroupLayout(device: GPUDevice): GPUBindGroupLayout {
  return device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: fragmentStage(), buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: fragmentStage(), buffer: { type: 'read-only-storage' } }
    ]
  });
}

export interface TexturedPipeline {
  pipeline: GPURenderPipeline;
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexCount: number;
  uniformBuffer: GPUBuffer;
  bindGroupLayout: GPUBindGroupLayout;
  /** Nearest sampling: a glyph cell maps one-to-one onto pixels. */
  textSampler: GPUSampler;
  /** Linear sampling: images are scaled by objectFit. */
  imageSampler: GPUSampler;
  /**
   * The same quads, blending premultiplied colour rather than a
   * straight-alpha glyph page: an opacity group's layer, bound with
   * `textSampler` since a layer is drawn one texel to a pixel, and a
   * picture, uploaded premultiplied and bound with `imageSampler`.
   */
  layerPipeline: GPURenderPipeline;
}

/**
 * Clears what it is drawn over to transparent: one triangle over the
 * whole target, written without blending, so a scissor makes it the
 * clear of one rectangle that a render pass's `loadOp` cannot be.
 */
const CLEAR_SHADER = /* wgsl */ `
@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corners = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(corners[index], 0.0, 1.0);
}

@fragment
fn fs() -> @location(0) vec4f {
  return vec4f(0.0);
}
`;

/** The pipeline that clears a frame's damage before it is drawn again; three vertices, no buffers. */
export function createClearPipeline(device: GPUDevice, format: GPUTextureFormat): GPURenderPipeline {
  const module = device.createShaderModule({ code: CLEAR_SHADER });
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs', buffers: [] },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
}

/**
 * One pass of a separable Gaussian: each pixel the weighted sum of its row's (or column's) neighbours out to three
 * deviations, read clamped to the region the blur was given, so a pixel past it is not read. Run across, then down.
 * Past 32 taps a side, it reads every few pixels: a wide blur loses nothing it would show.
 */
const BLUR_SHADER = /* wgsl */ `
struct Blur {
  direction: vec2f,
  deviation: f32,
  step: f32,
  low: vec2f,
  high: vec2f,
  grayscale: f32,
}

@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var<uniform> blur: Blur;

@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corners = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(corners[index], 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(source));
  var color = textureSampleLevel(source, sourceSampler, position.xy / size, 0.0);
  if (blur.deviation > 0.0) {
    let reach = ceil(3.0 * blur.deviation);
    let twoVariance = 2.0 * blur.deviation * blur.deviation;
    var sum = vec4f(0.0);
    var weight = 0.0;
    for (var offset = -reach; offset <= reach; offset = offset + blur.step) {
      let w = exp(-(offset * offset) / twoVariance);
      let at = clamp(position.xy + blur.direction * offset, blur.low, blur.high);
      sum = sum + w * textureSampleLevel(source, sourceSampler, at / size, 0.0);
      weight = weight + w;
    }
    color = sum / weight;
  }
  // CSS's grayscale(): toward the colour's luminance, which premultiplied
  // is the premultiplied luminance, so alpha needs no undoing.
  let luminance = dot(color.rgb, vec3f(0.2126, 0.7152, 0.0722));
  return vec4f(mix(color.rgb, vec3f(luminance), blur.grayscale), color.a);
}
`;

/**
 * Floats in one blur pass's uniform: direction, deviation, step, the region's low and high pixel centres, then how far
 * to turn it grey (0 to 1) and one of padding, the struct's size rounded to its eight-byte alignment. A deviation of 0
 * copies the texture, turned grey as asked: a `grayscale` subtree with no `blur`.
 */
export const BLUR_UNIFORM_FLOATS = 10;

/** The pipeline that blurs a texture one way into another, replacing what is there; three vertices, no buffers. */
export function createBlurPipeline(device: GPUDevice, format: GPUTextureFormat): GPURenderPipeline {
  const module = device.createShaderModule({ code: BLUR_SHADER });
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs', buffers: [] },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
}

const QUAD_VERTICES = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const QUAD_INDICES = new Uint16Array([0, 1, 2, 2, 1, 3]);

const vertexStage = (): number => (typeof GPUShaderStage !== 'undefined' ? GPUShaderStage.VERTEX : 0x1);
const fragmentStage = (): number => (typeof GPUShaderStage !== 'undefined' ? GPUShaderStage.FRAGMENT : 0x2);
const usage = {
  vertex: (): number => (typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.VERTEX : 0x20),
  index: (): number => (typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.INDEX : 0x10),
  uniform: (): number => (typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.UNIFORM : 0x40),
  copyDst: (): number => (typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.COPY_DST : 0x8)
};

/**
 * Source-over for a straight-alpha source onto a premultiplied target,
 * which is what the canvas is configured as. Colour is scaled by the
 * source alpha; alpha itself is not — with `src-alpha` there too, a
 * half-transparent fill over a transparent canvas came out a quarter
 * transparent, and every faint panel drew dimmer than on Canvas2D.
 */
const STRAIGHT_ALPHA_BLEND: GPUBlendState = {
  color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
};

/** Source-over for a premultiplied source: an opacity group's layer. */
const PREMULTIPLIED_BLEND: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
};

/**
 * Creates the primitive pipeline: rounded fills and borders.
 *
 * Static resources (quad geometry, pipeline, bind group layout) are
 * created once and reused for the lifetime of the renderer.
 */
export function createPrimitivePipeline(
  device: GPUDevice,
  format: GPUTextureFormat,
  frameLayout: GPUBindGroupLayout
): PrimitivePipeline {
  const module = device.createShaderModule({ code: PRIMITIVE_SHADER });

  const uniformLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: vertexStage() | fragmentStage(), buffer: { type: 'uniform' } }]
  });

  const pipeline = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [uniformLayout, frameLayout] }),
    vertex: { module, entryPoint: 'vs', buffers: [quadVertexLayout(), primitiveInstanceLayout()] },
    fragment: { module, entryPoint: 'fs', targets: [{ format, blend: STRAIGHT_ALPHA_BLEND }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
  if (pipeline === undefined) {
    throw new WebGPUError('Failed to create primitive render pipeline.', 'pipeline');
  }

  const { vertexBuffer, indexBuffer } = createQuad(device);
  const uniformBuffer = device.createBuffer({
    size: VIEW_UNIFORM_FLOATS * 4,
    usage: usage.uniform() | usage.copyDst()
  });
  const uniformBindGroup = device.createBindGroup({
    layout: uniformLayout,
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
  });

  return {
    pipeline,
    vertexBuffer,
    indexBuffer,
    indexCount: QUAD_INDICES.length,
    uniformBuffer,
    uniformBindGroup,
    uniformLayout
  };
}

/**
 * Creates the textured pipeline: one quad per rasterised text run or
 * image, each command binding its own texture.
 */
export function createTexturedPipeline(
  device: GPUDevice,
  format: GPUTextureFormat,
  frameLayout: GPUBindGroupLayout
): TexturedPipeline {
  const module = device.createShaderModule({ code: TEXTURED_SHADER });

  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vertexStage() | fragmentStage(), buffer: { type: 'uniform' } },
      { binding: 1, visibility: fragmentStage(), sampler: { type: 'filtering' } },
      { binding: 2, visibility: fragmentStage(), texture: {} }
    ]
  });

  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout, frameLayout] });
  const pipeline = device.createRenderPipeline({
    layout,
    vertex: { module, entryPoint: 'vs', buffers: [quadVertexLayout(), texturedInstanceLayout()] },
    fragment: { module, entryPoint: 'fs', targets: [{ format, blend: STRAIGHT_ALPHA_BLEND }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
  const layerPipeline = device.createRenderPipeline({
    layout,
    vertex: { module, entryPoint: 'vs', buffers: [quadVertexLayout(), texturedInstanceLayout()] },
    fragment: { module, entryPoint: 'fsLayer', targets: [{ format, blend: PREMULTIPLIED_BLEND }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
  if (pipeline === undefined || layerPipeline === undefined) {
    throw new WebGPUError('Failed to create textured render pipeline.', 'pipeline');
  }

  const { vertexBuffer, indexBuffer } = createQuad(device);
  const uniformBuffer = device.createBuffer({
    size: VIEW_UNIFORM_FLOATS * 4,
    usage: usage.uniform() | usage.copyDst()
  });

  return {
    pipeline,
    vertexBuffer,
    indexBuffer,
    indexCount: QUAD_INDICES.length,
    uniformBuffer,
    bindGroupLayout,
    textSampler: device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' }),
    imageSampler: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    layerPipeline
  };
}

function createQuad(device: GPUDevice): { vertexBuffer: GPUBuffer; indexBuffer: GPUBuffer } {
  const vertexBuffer = device.createBuffer({
    size: QUAD_VERTICES.byteLength,
    usage: usage.vertex(),
    mappedAtCreation: true
  });
  new Float32Array(vertexBuffer.getMappedRange()).set(QUAD_VERTICES);
  vertexBuffer.unmap();

  const indexBuffer = device.createBuffer({
    size: QUAD_INDICES.byteLength,
    usage: usage.index(),
    mappedAtCreation: true
  });
  new Uint16Array(indexBuffer.getMappedRange()).set(QUAD_INDICES);
  indexBuffer.unmap();
  return { vertexBuffer, indexBuffer };
}

function quadVertexLayout(): GPUVertexBufferLayout {
  return {
    arrayStride: 8,
    stepMode: 'vertex',
    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
  };
}

/** Mirrors the float layout documented on INSTANCE_STRIDE_FLOATS. */
function primitiveInstanceLayout(): GPUVertexBufferLayout {
  return {
    arrayStride: INSTANCE_STRIDE_BYTES,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 1, offset: 0, format: 'float32x2' }, // pos
      { shaderLocation: 2, offset: 8, format: 'float32x2' }, // size
      { shaderLocation: 3, offset: 16, format: 'float32x4' }, // color
      { shaderLocation: 4, offset: 32, format: 'float32x3' }, // radius, opacity, borderWidth
      { shaderLocation: 5, offset: 44, format: 'float32' }, // kind, written as a float like the rest
      { shaderLocation: 6, offset: 48, format: 'float32x2' }, // transform a
      { shaderLocation: 7, offset: 56, format: 'float32x2' }, // transform b
      { shaderLocation: 8, offset: 64, format: 'float32x2' }, // transform c
      { shaderLocation: 9, offset: 72, format: 'float32' }, // clip index
      { shaderLocation: 10, offset: 76, format: 'float32' }, // gradient index
      { shaderLocation: 11, offset: 80, format: 'float32x4' }, // shadow: offset, spread, other radius
      { shaderLocation: 12, offset: 96, format: 'float32x4' }, // corner radii
      { shaderLocation: 13, offset: 112, format: 'float32x4' } // the other shape's corner radii
    ]
  };
}

/** Mirrors the float layout documented on TEXTURED_STRIDE_FLOATS. */
function texturedInstanceLayout(): GPUVertexBufferLayout {
  return {
    arrayStride: TEXTURED_STRIDE_BYTES,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 1, offset: 0, format: 'float32x2' }, // pos
      { shaderLocation: 2, offset: 8, format: 'float32x2' }, // size
      { shaderLocation: 3, offset: 16, format: 'float32' }, // opacity
      { shaderLocation: 4, offset: 20, format: 'float32' }, // clip index
      { shaderLocation: 5, offset: 24, format: 'float32x2' }, // transform a
      { shaderLocation: 6, offset: 32, format: 'float32x2' }, // transform b
      { shaderLocation: 7, offset: 40, format: 'float32x2' }, // transform c
      { shaderLocation: 8, offset: 48, format: 'float32x2' }, // uv origin
      { shaderLocation: 9, offset: 56, format: 'float32x2' } // uv size
    ]
  };
}
