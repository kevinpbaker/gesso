/**
 * The whole wire format, which is deliberately smaller than the
 * channel protocol it carries.
 *
 * Three frames in each direction. `open` says a named channel wants a
 * stream, `data` carries one channel message, `close` ends a stream.
 * Nothing here knows what a channel is, what a patch is, or what a
 * command is: a frame's `body` is a string this module produced by
 * serializing a value it never looked inside. That restraint is the
 * rule the bridge keeps, and it is what keeps the page's main thread
 * a transport rather than a router.
 */
import type { NativeEvent, NativeRequest, NativeResult } from '../app/native';

/**
 * How much of a serialized message goes in one frame.
 *
 * Electrobun's transport fails above roughly 8 MiB in a single
 * message, and it fails badly: the main process throws while draining
 * and the sender sees only a timeout, so the real error is in a log
 * nobody is reading. A megabyte leaves eight times the headroom and
 * costs nothing at the measured rates.
 */
export const DEFAULT_CHUNK_BYTES = 1_048_576;

export type GessoFrame =
  | { readonly kind: 'open'; readonly stream: number; readonly name: string }
  | {
      readonly kind: 'data';
      readonly stream: number;
      readonly body: string;
      /** Absent unless the message was split; then 0-based. */
      readonly part?: number;
      /** Absent unless the message was split; then how many parts to expect. */
      readonly parts?: number;
    }
  | { readonly kind: 'close'; readonly stream: number }
  /**
   * The adapter's own traffic, which is not a channel: the appearance
   * the platform is in, a url the application wants opened outside the
   * window, one of its own routes it wants opened in a new window, where
   * it is now, and whether it is still running.
   * It carries a name and a serialized payload for
   * the same reason a `data` frame carries a body, and it is a
   * separate kind so that nothing has to reserve a stream number.
   */
  | { readonly kind: 'control'; readonly name: string; readonly body: string };

/**
 * The stream name the page's native host opens (`RemoteBridge.native`).
 * Not a channel: the other process answers it itself, and a channel
 * cannot be named this, because channel names never start with `gesso:native`.
 */
export const NATIVE_STREAM = 'gesso:native';

/** What travels on the native stream, each way. */
export type NativeStreamMessage =
  | { readonly id: number; readonly request: NativeRequest }
  | { readonly id: number; readonly result: NativeResult }
  | { readonly event: NativeEvent };

export function isGessoFrame(value: unknown): value is GessoFrame {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return kind === 'open' || kind === 'data' || kind === 'close' || kind === 'control';
}

/**
 * The key a byte array is written under in a frame's JSON. A channel
 * value's own keys never start with a NUL, so nothing else is read as
 * bytes.
 */
const BYTES = '\u0000gesso:bytes';

const TYPED: Readonly<Record<string, new (buffer: ArrayBuffer) => ArrayBufferView>> = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
  DataView
};

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

function fromBase64(base64: string): ArrayBuffer {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) {
    bytes[at] = text.charCodeAt(at);
  }
  return bytes.buffer;
}

/**
 * Prepares a value for JSON. A `SharedArrayBuffer` is memory two
 * threads of one page read at once, and another process cannot read
 * it: JSON would quietly turn it into `{}`, so it is refused here, by
 * name. Bytes (an `ArrayBuffer`, a typed array, a `DataView`), which a
 * command may carry (a file the person picked), would become an object
 * of numbered keys, so each is written as base64 under `BYTES` and
 * `reviveBytes` makes it the same kind of array again on the far side.
 */
function prepare(this: unknown, key: string, value: unknown): unknown {
  const shared =
    typeof SharedArrayBuffer !== 'undefined' &&
    (value instanceof SharedArrayBuffer || (ArrayBuffer.isView(value) && value.buffer instanceof SharedArrayBuffer));
  if (shared) {
    throw new Error(
      `A channel message holds a SharedArrayBuffer${key === '' ? '' : ` at '${key}'`}, which cannot cross to another process. ` +
        'Shared memory works between the workers of one page; across a process boundary send the bytes as data.'
    );
  }
  if (value instanceof ArrayBuffer) {
    return { [BYTES]: 'ArrayBuffer', base64: toBase64(new Uint8Array(value)) };
  }
  if (ArrayBuffer.isView(value)) {
    const kind = value.constructor.name in TYPED ? value.constructor.name : 'Uint8Array';
    return { [BYTES]: kind, base64: toBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  }
  return value;
}

/** Turns what `prepare` wrote for bytes back into bytes of the same kind. */
function reviveBytes(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const kind = (value as Record<string, unknown>)[BYTES];
  const base64 = (value as { base64?: unknown }).base64;
  if (typeof kind !== 'string' || typeof base64 !== 'string') {
    return value;
  }
  const buffer = fromBase64(base64);
  if (kind === 'ArrayBuffer') {
    return buffer;
  }
  return new (TYPED[kind] ?? Uint8Array)(buffer);
}

/** Wraps one control message. Never split: these are small by construction. */
export function frameControl(name: string, payload: unknown): GessoFrame {
  return { kind: 'control', name, body: JSON.stringify(payload ?? null) ?? 'null' };
}

/**
 * Serializes one channel message into the frames that carry it.
 *
 * JSON rather than structured clone, because the transport underneath
 * is JSON either way: `Electroview.createTransport` stringifies every
 * message before it encrypts it. That means `undefined` inside a value
 * does not survive, which is true of this transport with or without
 * this module, and which a view key cannot rely on anyway. Bytes do
 * survive: they are written as base64 and made bytes again on arrival.
 */
export function frameData(stream: number, value: unknown, chunkBytes = DEFAULT_CHUNK_BYTES): GessoFrame[] {
  const body = JSON.stringify(value, prepare);
  if (body === undefined) {
    throw new Error(
      `A channel message for stream ${stream} could not be serialized. Only plain data crosses a channel; see requirePlainData.`
    );
  }
  if (body.length <= chunkBytes) {
    return [{ kind: 'data', stream, body }];
  }
  const parts = Math.ceil(body.length / chunkBytes);
  const frames: GessoFrame[] = [];
  for (let part = 0; part < parts; part++) {
    frames.push({
      kind: 'data',
      stream,
      body: body.slice(part * chunkBytes, (part + 1) * chunkBytes),
      part,
      parts
    });
  }
  return frames;
}

/**
 * Puts split messages back together.
 *
 * The transport delivers in order (`Electroview` dispatches through a
 * promise tail that preserves frame order), so a part that arrives out
 * of turn is a bug rather than a race, and it says so instead of
 * quietly assembling a corrupt message.
 */
export class FrameAssembler {
  private readonly partial = new Map<number, { parts: number; chunks: string[] }>();

  /**
   * Returns the value a `data` frame completes, or `undefined` while
   * more parts are still to come.
   */
  take(frame: GessoFrame & { kind: 'data' }): unknown {
    if (frame.parts === undefined) {
      return JSON.parse(frame.body, reviveBytes);
    }
    const held = this.partial.get(frame.stream) ?? { parts: frame.parts, chunks: [] };
    const expected = held.chunks.length;
    if (frame.part !== expected) {
      this.partial.delete(frame.stream);
      throw new Error(
        `Stream ${frame.stream} received part ${String(frame.part)} when part ${expected} was next. ` +
          'Frames are expected in order; a gap means the transport reordered or dropped one.'
      );
    }
    held.chunks.push(frame.body);
    if (held.chunks.length < held.parts) {
      this.partial.set(frame.stream, held);
      return undefined;
    }
    this.partial.delete(frame.stream);
    return JSON.parse(held.chunks.join(''), reviveBytes);
  }

  /** Drops anything half-received for a stream that has closed. */
  forget(stream: number): void {
    this.partial.delete(stream);
  }
}
