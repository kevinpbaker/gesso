import type { Patch } from './StorePatch';

/**
 * A two-way channel endpoint. `MessagePort` satisfies it, as does a
 * test double, so nothing in the channel layer depends on Worker.
 */
export interface ChannelPort {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

/**
 * Render thread → the thread that owns the channel.
 *
 * A command's first argument stayed `payload` when commands learned to
 * take more than one, and the rest travel beside it. That is not
 * tidiness: an older view talking to a newer application worker sends
 * no `rest`, which reads as the one-argument call it is, and an older
 * application worker ignores the field, which is exactly what it did
 * before the field existed.
 *
 * `id` is there when the view asked for the outcome (`request`), and is
 * what the answer comes back under. A command that was only sent has
 * none, and nothing crosses to say it finished.
 */
export type ChannelClientMessage =
  | { type: 'channel:sync' }
  | { type: 'channel:command'; command: string; payload: unknown; rest?: unknown[]; id?: number };

/** What a request failed with, flat: an `Error` loses its `name` in a clone and everything in JSON. */
export interface ChannelFailure {
  message: string;
  name?: string;
  stack?: string;
}

/** The owning thread → render thread. */
export type ChannelHostMessage =
  | { type: 'channel:patch'; patches: Patch[] }
  | { type: 'channel:error'; message: string; stack?: string }
  | { type: 'channel:answer'; id: number; value?: unknown; error?: ChannelFailure };

export function isChannelClientMessage(value: unknown): value is ChannelClientMessage {
  const type = (value as { type?: unknown } | null)?.type;
  return type === 'channel:sync' || type === 'channel:command';
}

export function isChannelHostMessage(value: unknown): value is ChannelHostMessage {
  const type = (value as { type?: unknown } | null)?.type;
  return type === 'channel:patch' || type === 'channel:error' || type === 'channel:answer';
}
