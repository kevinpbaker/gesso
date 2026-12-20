import type { UiTheme } from 'gesso-core';

import type { PictureChannel } from './PictureChannel';
import type { PictureDrawer } from './PictureDrawer';
import type { PictureInputs, PictureToRenderMessage, RenderToPictureMessage } from './PictureProtocol';

/** What one `Picture` asks for. */
export interface PictureRequest {
  readonly name: string;
  readonly inputs: PictureInputs;
  /** A key the app bumps when the picture should be drawn again though its inputs did not change. */
  readonly version: string | number | undefined;
  /** In logical pixels. */
  readonly width: number;
  readonly height: number;
  readonly theme: UiTheme | undefined;
  /** 0 in view, 1 near it. */
  readonly priority: number;
}

/** A request being answered: cancel it when the picture leaves view or goes. */
export interface PictureTicket {
  cancel(): void;
  /** Moves it ahead of, or behind, the others (in view or near). */
  prioritize(priority: number): void;
}

/** How many bytes of pictures are kept for reuse, beyond those on view. */
export const PICTURE_MEMORY_BUDGET = 96 * 1024 * 1024;

interface Entry {
  readonly key: string;
  bitmap: ImageBitmap | null;
  readonly bytes: number;
  /** The tickets waiting for it, or shown it. */
  readonly holders: Set<Holder>;
  /** The request id at the worker while it is being drawn. */
  pending: number | null;
  priority: number;
  readonly request: Omit<PictureRequest, 'priority'> & { readonly scale: number };
}

interface Holder {
  readonly deliver: (bitmap: ImageBitmap) => void;
  priority: number;
}

/**
 * Draws the named pictures the render worker shows (`Picture`), on a
 * picture worker when the page started one, and otherwise here, a
 * picture at a time between other tasks.
 *
 * A picture is asked for when it is laid out and in view, sized to
 * device pixels, and the one asked for is drawn once however many show
 * it. What is in view is drawn before what is near it; one that leaves
 * view before it is drawn is not drawn. Drawn pictures are kept for
 * reuse within `PICTURE_MEMORY_BUDGET`, the least recently shown let go
 * first; those on view are always kept.
 */
export class PictureService {
  /** The runtime's picture code, made the first time a picture asks for it. */
  static of(channel: PictureChannel): PictureService {
    if (!(channel.service instanceof PictureService)) {
      channel.service = new PictureService(channel);
    }
    return channel.service as PictureService;
  }
  private readonly entries = new Map<string, Entry>();
  private readonly byId = new Map<number, Entry>();
  private nextId = 1;
  private kept = 0;
  private readonly themes = new WeakMap<UiTheme, number>();
  private nextTheme = 1;
  private sentFonts = 0;
  /** Draws here when there is no picture worker; loaded with the pictures, on demand. */
  private local: Promise<PictureDrawer> | null = null;
  private warned = false;

  constructor(private readonly host: PictureChannel) {
    host.port?.addEventListener('message', this.received);
    host.port?.start();
  }

  /** How many bytes of drawn pictures no one shows are kept for reuse. */
  get keptBytes(): number {
    return this.kept;
  }

  /** Asks for a picture; `deliver` is called with it once it is drawn, and again if it is drawn anew. */
  request(request: PictureRequest, deliver: (bitmap: ImageBitmap) => void): PictureTicket {
    const scale = this.host.pixelRatio();
    const key = this.keyOf(request, scale);
    let entry = this.entries.get(key);
    if (entry === undefined) {
      entry = {
        key,
        bitmap: null,
        bytes: Math.ceil(request.width * scale) * Math.ceil(request.height * scale) * 4,
        holders: new Set(),
        pending: null,
        priority: request.priority,
        request: { ...request, scale }
      };
      this.entries.set(key, entry);
    } else {
      // Shown again: the most recently used, let go of last.
      this.entries.delete(key);
      this.entries.set(key, entry);
    }
    const holder: Holder = { deliver, priority: request.priority };
    entry.holders.add(holder);
    if (entry.bitmap !== null) {
      deliver(entry.bitmap);
    } else if (entry.pending === null) {
      this.ask(entry);
    } else {
      // Already on its way: drawn once, sooner if this one is in view.
      this.reprioritize(entry);
    }
    const settled = entry;
    return {
      cancel: () => this.release(settled, holder),
      prioritize: priority => {
        holder.priority = priority;
        this.reprioritize(settled);
      }
    };
  }

  /** Lets go of every picture kept, as a disposed runtime does. */
  dispose(): void {
    this.host.port?.removeEventListener('message', this.received);
    for (const entry of this.entries.values()) {
      entry.bitmap?.close();
    }
    this.entries.clear();
    this.byId.clear();
    this.kept = 0;
    void this.local?.then(drawer => drawer.dispose());
  }

  private keyOf(request: PictureRequest, scale: number): string {
    let theme = 0;
    if (request.theme !== undefined) {
      theme = this.themes.get(request.theme) ?? 0;
      if (theme === 0) {
        theme = this.nextTheme++;
        this.themes.set(request.theme, theme);
      }
    }
    const scheme = this.host.colorScheme();
    return JSON.stringify([
      request.name,
      request.inputs,
      request.version ?? null,
      Math.round(request.width * scale),
      Math.round(request.height * scale),
      theme,
      scheme,
      this.host.fonts().length
    ]);
  }

  private ask(entry: Entry): void {
    entry.priority = Math.min(...[...entry.holders].map(holder => holder.priority));
    if (entry.pending !== null) {
      this.send({ type: 'cancel', id: entry.pending });
      this.byId.delete(entry.pending);
    }
    const id = this.nextId++;
    entry.pending = id;
    this.byId.set(id, entry);
    const { request } = entry;
    this.send({
      type: 'draw',
      id,
      name: request.name,
      inputs: request.inputs,
      width: request.width,
      height: request.height,
      scale: request.scale,
      theme: request.theme,
      colorScheme: this.host.colorScheme(),
      priority: entry.priority
    });
  }

  /** Sends a message to the picture worker, or to the drawer here; the fonts declared since the last go first. */
  private send(message: RenderToPictureMessage): void {
    const host = this.host;
    const fonts = host.fonts();
    const fresh: RenderToPictureMessage | null =
      message.type === 'draw' && fonts.length > this.sentFonts
        ? { type: 'fonts', fonts: fonts.slice(this.sentFonts) }
        : null;
    if (fresh !== null) {
      this.sentFonts = fonts.length;
    }
    if (host.port !== undefined) {
      if (fresh !== null) {
        host.port.postMessage(fresh);
      }
      host.port.postMessage(message);
      return;
    }
    const drawer = this.localDrawer();
    void drawer?.then(local => {
      if (fresh !== null) {
        local.receive(fresh);
      }
      local.receive(message);
    });
  }

  /**
   * The drawer for this thread, when there is no picture worker: the
   * pictures and the code that draws them load the first time one is
   * asked for, so a render worker that shows none carries neither.
   */
  private localDrawer(): Promise<PictureDrawer> | null {
    const pictures = this.host.load;
    if (pictures === undefined) {
      if (!this.warned) {
        this.warned = true;
        console.warn(
          'A Picture has nowhere to be drawn: start a picture worker (createApp({ pictureWorker })), or give the ' +
            'render worker the pictures to draw them itself (renderRoot(App).usePictures(() => import(...))).'
        );
      }
      return null;
    }
    this.local ??= Promise.all([pictures(), import('./PictureDrawer')]).then(
      ([registry, { PictureDrawer }]) => new PictureDrawer(registry, message => this.landed(message))
    );
    return this.local;
  }

  private reprioritize(entry: Entry): void {
    if (entry.pending === null) {
      return;
    }
    const priority = Math.min(...[...entry.holders].map(holder => holder.priority));
    if (priority !== entry.priority) {
      this.ask(entry);
    }
  }

  private release(entry: Entry, holder: Holder): void {
    entry.holders.delete(holder);
    if (entry.holders.size > 0) {
      return;
    }
    if (entry.pending !== null) {
      // Left view before it was drawn: not drawn.
      this.send({ type: 'cancel', id: entry.pending });
      this.byId.delete(entry.pending);
      entry.pending = null;
      this.entries.delete(entry.key);
      return;
    }
    this.keep();
  }

  /** Lets go of the least recently shown pictures no one shows, past the budget. */
  private keep(): void {
    let kept = 0;
    for (const entry of this.entries.values()) {
      if (entry.bitmap !== null && entry.holders.size === 0) {
        kept += entry.bytes;
      }
    }
    for (const entry of this.entries.values()) {
      if (kept <= PICTURE_MEMORY_BUDGET) {
        break;
      }
      if (entry.bitmap !== null && entry.holders.size === 0) {
        entry.bitmap.close();
        this.entries.delete(entry.key);
        kept -= entry.bytes;
      }
    }
    this.kept = kept;
  }

  private readonly received = (event: MessageEvent<PictureToRenderMessage>): void => {
    this.landed(event.data);
  };

  private landed(message: PictureToRenderMessage): void {
    const entry = this.byId.get(message.id);
    this.byId.delete(message.id);
    if (entry === undefined || entry.pending !== message.id) {
      if (message.type === 'drawn') {
        message.bitmap.close();
      }
      return;
    }
    entry.pending = null;
    if (message.type === 'failed') {
      console.warn(`Picture '${entry.request.name}' could not be drawn: ${message.message}`);
      this.entries.delete(entry.key);
      return;
    }
    entry.bitmap = message.bitmap;
    for (const holder of entry.holders) {
      holder.deliver(message.bitmap);
    }
    this.keep();
  }
}
