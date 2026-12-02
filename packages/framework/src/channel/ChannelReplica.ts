import { InputCell } from '../Input';
import { applyPatches, type Patch } from './StorePatch';
import { isChannelHostMessage, type ChannelClientMessage, type ChannelPort } from './ChannelProtocol';
import { viewKeys, type ChannelToken } from './ChannelToken';
import { isPortErrorMessage } from '../worker/WorkerPorts';

/**
 * The render thread's end of a channel.
 *
 * It runs none of the application's logic. It holds the latest value
 * of each view key and forwards commands, and that asymmetry is the
 * point — the work stays on the thread that owns the data.
 *
 * Every key is an `InputCell`: a component reads it, binds it, and
 * cannot write it, which is the same contract a prop has. Whether a
 * value arrived from a parent or from across the barrier makes no
 * difference to the component that reads it, so it is not worth a
 * second name.
 */
export class ChannelReplica<View extends object, Commands extends object> {
  private readonly cells = new Map<string, InputCell<unknown>>();
  private readonly commandProxy: Commands;
  private errorListener: ((message: string, stack?: string) => void) | null = null;
  private pending: Patch[] | null = null;
  private scheduleFlush: (() => void) | null = null;

  constructor(
    private readonly token: ChannelToken<View, Commands>,
    private readonly port: ChannelPort
  ) {
    for (const key of viewKeys(token)) {
      // Seeded from the token, so nothing ever observes `undefined`
      // for a declared key. The provider starts from the same value,
      // so an application already in its initial state sends nothing.
      const cell = new InputCell((token.initial as Record<string, unknown>)[key]);
      cell.label = `${token.name}.${key}`;
      this.cells.set(key, cell);
    }
    this.commandProxy = this.createCommandProxy();
    this.port.onmessage = event => this.receive(event.data);
    // Asking rather than waiting to be pushed to keeps the two ends
    // independent of which finished starting up first.
    this.post({ type: 'channel:sync' });
  }

  /** The view keys, each an `InputCell` to read or bind. */
  get view(): { readonly [K in keyof View]: InputCell<View[K]> } {
    return this.viewProxy as { readonly [K in keyof View]: InputCell<View[K]> };
  }

  /**
   * The channel's commands, typed as declared.
   *
   * Fire and forget: the effect comes back as a patch, never a return
   * value. There is no synchronous answer across a thread, and
   * pretending otherwise would invite code that cannot work.
   */
  get send(): Commands {
    return this.commandProxy;
  }

  private readonly viewProxy = new Proxy({} as Record<string, InputCell<unknown>>, {
    get: (_target, property): unknown => {
      if (typeof property !== 'string') {
        return undefined;
      }
      const cell = this.cells.get(property);
      if (cell === undefined) {
        const names = [...this.cells.keys()].sort().join(', ');
        throw new Error(
          `'${property}' is not a view key on channel '${this.token.name}'. ` +
            `Declared keys: ${names.length > 0 ? names : '(none)'}.`
        );
      }
      return cell;
    },
    // Enumerable, so `Object.keys(view)` and a spread list the declared
    // keys. With only `get`, both silently found nothing: an app that
    // snapshotted a view by walking its keys got an empty object.
    has: (_target, property) => typeof property === 'string' && this.cells.has(property),
    ownKeys: () => [...this.cells.keys()],
    getOwnPropertyDescriptor: (_target, property) => {
      const cell = typeof property === 'string' ? this.cells.get(property) : undefined;
      return cell === undefined ? undefined : { value: cell, enumerable: true, configurable: true, writable: false };
    }
  });

  private createCommandProxy(): Commands {
    return new Proxy({} as Commands, {
      get: (_target, property): unknown => {
        if (typeof property !== 'string') {
          return undefined;
        }
        return (...args: unknown[]) => {
          // Every argument crosses. A second one used to be dropped on
          // the floor with a warning, so `move(from, to)` had to be
          // written `move({ from, to })` and taken apart again on the
          // other side; the first still travels as `payload` and the
          // rest beside it, which is what keeps the two ends able to
          // be different builds.
          this.post(
            args.length > 1
              ? { type: 'channel:command', command: property, payload: args[0], rest: args.slice(1) }
              : { type: 'channel:command', command: property, payload: args[0] }
          );
        };
      }
    }) as Commands;
  }

  /** Receives errors reported by the thread that owns the channel. */
  onError(listener: ((message: string, stack?: string) => void) | null): void {
    this.errorListener = listener;
  }

  private receive(data: unknown): void {
    if (isPortErrorMessage(data)) {
      // Nothing on the other thread serves this channel's name.
      // Reported like any other channel error, because from here it is
      // one: no patch will ever arrive.
      this.report(data.message);
      return;
    }
    if (!isChannelHostMessage(data)) {
      return;
    }
    if (data.type === 'channel:error') {
      this.report(data.message, data.stack);
      return;
    }
    if (this.pending === null) {
      this.applyPatches(data.patches);
      return;
    }
    // One at a time: spread into `push`, a message of more patches than
    // a call takes arguments (a worksheet's thousands of plot points)
    // overflows the stack, and the message is lost.
    for (const patch of data.patches) {
      this.pending.push(patch);
    }
    this.scheduleFlush?.();
  }

  private report(message: string, stack?: string): void {
    const listener =
      this.errorListener ?? ((text, trace) => console.error(`[gesso channel ${this.token.name}] ${text}`, trace));
    listener(message, stack);
  }

  /**
   * Defers patch application to the next frame.
   *
   * A chatty application thread can deliver many patches between two
   * frames. Applied on arrival each one pushes a value through the
   * bindings watching it, rebuilding a subtree once per patch when
   * only the last state is ever drawn. Queued, a burst costs one pass.
   */
  deferPatches(scheduleFlush: () => void): void {
    this.scheduleFlush = scheduleFlush;
    this.pending = [];
  }

  get hasPendingPatches(): boolean {
    return this.pending !== null && this.pending.length > 0;
  }

  flush(): void {
    if (this.pending === null || this.pending.length === 0) {
      return;
    }
    const batch = this.pending;
    this.pending = [];
    this.applyPatches(batch);
  }

  /**
   * Applies a batch, emitting once per affected key.
   *
   * Grouping matters: a batch touching one key three times must not
   * push three values through the bindings watching it. And every key's
   * patches are applied before any cell is told, so a batch that fails
   * part way tells nobody, rather than leaving the screen showing the
   * first keys of a change and not the rest.
   */
  applyPatches(patches: readonly Patch[]): void {
    const byKey = new Map<string, Patch[]>();
    for (const patch of patches) {
      const existing = byKey.get(patch.projection);
      if (existing === undefined) {
        byKey.set(patch.projection, [patch]);
      } else {
        existing.push(patch);
      }
    }
    const cells: InputCell<unknown>[] = [];
    const values: unknown[] = [];
    for (const [key, group] of byKey) {
      const cell = this.cells.get(key);
      if (cell === undefined) {
        // A key this build does not know about. Ignoring it lets a
        // newer application thread talk to an older view.
        continue;
      }
      cells.push(cell);
      values.push(applyPatches(cell.value, group));
    }
    for (let index = 0; index < cells.length; index++) {
      cells[index].next(values[index]);
    }
  }

  private post(message: ChannelClientMessage): void {
    this.port.postMessage(message);
  }

  dispose(): void {
    this.port.onmessage = null;
  }
}
