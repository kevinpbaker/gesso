import type { UiNode } from '../graph/UiNode';
import {
  dragSessionFor,
  type UiDragOffer,
  type UiDragOutContent,
  type UiDragOutMessage,
  type UiDragOutSource,
  type UiDragPayload,
  type UiDragResult,
  type UiDragSession,
  type UiDropEffect
} from '../input/UiDragSession';
import { UiEventType, type UiPointerEvent } from '../input/UiInputEvent';
import { defineModifier, type UiModifier } from './UiModifier';
import type { UiModifierHost } from './UiModifierHost';

/** How a drag out of the application ended. */
export interface DragOutEnd {
  /**
   * What the application it was dropped on did with it, as the system
   * says: `'none'` when nothing took it, and null where the system does
   * not say (files out of a desktop window on macOS). Not every
   * application tells the system the truth, so this is something to show
   * and nothing to delete the original for.
   */
  readonly effect: UiDropEffect | null;
  /** The zone of this application that took it instead, given a `payload`; null otherwise. */
  readonly inside: UiDragResult | null;
}

export interface DragOutOptions {
  /**
   * What is carried out, or a function that says, which is asked as the
   * pointer comes to rest on the element. It may answer later: what a
   * drag carries has to be there when the drag starts, so until it has
   * answered there is nothing to drag. Null for nothing.
   */
  readonly data:
    | UiDragOutContent
    | (() => UiDragOutContent | null | undefined | Promise<UiDragOutContent | null | undefined>);
  /**
   * What the application's own drop zones are offered while the drag is
   * over them. Without it none of them takes the drag.
   */
  readonly payload?: UiDragPayload | (() => UiDragPayload);
  /** Properties to write while the drag runs. */
  readonly dragging?: Readonly<Record<string, unknown>>;
  readonly onStart?: () => void;
  readonly onEnd?: (end: DragOutEnd) => void;
}

/** How long the pointer rests on an element before it is asked for its data. Crossing a list asks none of its rows. */
const REST_MS = 40;

/**
 * Lets the element be dragged out of the application: into a folder,
 * a document, another browser window.
 *
 * It is the platform's own drag and not the framework's, because only
 * the platform can carry anything past the window. So the pointer
 * carries a picture of the element while the element stays where it is,
 * and the drag starts and is dropped by the system's rules. That is why
 * this is not an option of `dragSource`, whose drag is the pointer's own
 * moves and ends at the window's edge. `payload` lets the same drag land
 * on a `dropTarget` in the application too.
 *
 * A mouse or a pen drags out. A finger does not: what a finger does on
 * the canvas is a pan or a long press, and the platform's drag would
 * have to take one of them.
 */
const dragOutKind = defineModifier<DragOutOptions>({
  name: 'dragOut',
  attach(host, options) {
    outs.set(host, new DragOut(host, options).attach());
  },
  update(host, options) {
    outs.get(host)?.setOptions(options);
  }
});

const outs = new WeakMap<UiModifierHost, DragOut>();

export function dragOut(options: DragOutOptions): UiModifier<DragOutOptions> {
  return dragOutKind(options);
}

/** The sources the pointer is in that have something to offer, by session: they nest, and the deepest is offered. */
const offering = new WeakMap<UiDragSession, Set<DragOut>>();
let nextOffer = 1;

class DragOut implements UiDragOutSource {
  offer!: UiDragOffer;
  private session: UiDragSession | null = null;
  private over = false;
  private dragging = false;
  private resting: ReturnType<typeof setTimeout> | null = null;
  /** Counts the times it was asked, so that a late answer to an earlier one is known. */
  private asked = 0;
  private inside: UiDragResult | null = null;

  constructor(
    private readonly host: UiModifierHost,
    private options: DragOutOptions
  ) {}

  get node(): UiNode {
    return this.host.node;
  }

  attach(): this {
    // A press and a move is the drag, as on a page, and not a selection of what the element says.
    this.host.set('selectable', false);
    this.host.on(UiEventType.PointerEnter, event => this.enter(event as UiPointerEvent));
    this.host.on(UiEventType.PointerLeave, () => {
      this.over = false;
      if (!this.dragging) {
        this.withdraw();
      }
    });
    // A press too quick to have rested first.
    this.host.on(UiEventType.PointerDown, () => {
      if (this.resting !== null) {
        this.ask();
      }
    });
    this.host.own(() => {
      this.over = false;
      if (this.session?.state?.source === this.node) {
        this.session.cancel();
      }
      this.withdraw();
    });
    return this;
  }

  setOptions(options: DragOutOptions): void {
    const changed = options.data !== this.options.data && typeof options.data !== 'function';
    this.options = options;
    // Data given as it is and not asked for has changed under the pointer.
    if (changed && this.over && !this.dragging && this.resting === null) {
      this.ask();
    }
  }

  private enter(event: UiPointerEvent): void {
    this.over = true;
    if (event.pointer.kind === 'touch' || this.dragging) {
      return;
    }
    this.rested();
    this.resting = setTimeout(() => this.ask(), REST_MS);
  }

  private rested(): void {
    if (this.resting !== null) {
      clearTimeout(this.resting);
      this.resting = null;
    }
  }

  private ask(): void {
    this.rested();
    const asked = ++this.asked;
    const { data } = this.options;
    const answer = typeof data === 'function' ? data() : data;
    if (answer instanceof Promise) {
      void answer.then(content => {
        if (asked === this.asked) {
          this.present(content);
        }
      });
    } else {
      this.present(answer);
    }
  }

  private present(content: UiDragOutContent | null | undefined): void {
    const box = this.host.layoutBox();
    if (!this.over || this.dragging || box === null || content === null || content === undefined) {
      return;
    }
    const { text, html, url } = content;
    const files = (content.files ?? []).map(({ name, mediaType, bytes, path }) => {
      const type = mediaType ?? ((bytes instanceof Blob ? bytes.type : '') || 'application/octet-stream');
      return {
        name,
        mediaType: type,
        ...(bytes === undefined
          ? {}
          : { bytes: bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type }) }),
        ...(path === undefined ? {} : { path })
      };
    });
    if (text === undefined && html === undefined && url === undefined && files.length === 0) {
      return;
    }
    this.withdraw(false);
    this.offer = {
      id: nextOffer++,
      ...(text === undefined ? {} : { text }),
      ...(html === undefined ? {} : { html }),
      ...(url === undefined ? {} : { url }),
      files,
      box
    };
    // Resolved here rather than at attach, by when the node is where it belongs.
    this.session = dragSessionFor(this.node);
    let sources = offering.get(this.session);
    if (sources === undefined) {
      offering.set(this.session, (sources = new Set()));
    }
    sources.add(this);
    choose(this.session, sources);
  }

  /** Takes back what was offered, and with `tell` false only to offer something else at once. */
  private withdraw(tell = true): void {
    this.rested();
    this.asked++;
    const sources = this.session === null ? undefined : offering.get(this.session);
    if (sources?.delete(this) !== true) {
      return;
    }
    if (tell) {
      choose(this.session!, sources);
    } else if (this.session!.out === this) {
      // The same source with other data is another offer.
      this.session!.out = null;
    }
  }

  heard(message: UiDragOutMessage): void {
    // About an offer it has made another since.
    if (message.id !== this.offer.id || (message.phase !== 'start' && !this.dragging)) {
      return;
    }
    const session = this.session!;
    switch (message.phase) {
      case 'start':
        this.dragging = true;
        this.inside = null;
        for (const [property, value] of Object.entries(this.options.dragging ?? {})) {
          this.host.set(property, value);
        }
        this.options.onStart?.();
        break;
      case 'over':
      case 'drop': {
        const { payload } = this.options;
        if (payload === undefined) {
          return;
        }
        if (session.state?.source !== this.node) {
          session.begin(typeof payload === 'function' ? payload() : payload, message.x, message.y, this.node);
        } else {
          session.move(message.x, message.y);
        }
        if (message.phase === 'drop') {
          this.inside = session.end();
        }
        break;
      }
      case 'leave':
        // Out of the window, and perhaps back.
        if (session.state?.source === this.node) {
          session.cancel();
        }
        break;
      case 'end':
        this.dragging = false;
        if (session.state?.source === this.node) {
          session.cancel();
        }
        for (const property of Object.keys(this.options.dragging ?? {})) {
          this.host.clear(property);
        }
        // Where the pointer is now, nobody has said: the platform had it. It says as it next moves.
        this.options.onEnd?.({ effect: message.effect, inside: this.inside });
        if (this.over) {
          this.ask();
        } else {
          this.withdraw();
        }
        break;
    }
  }
}

function choose(session: UiDragSession, sources: Set<DragOut>): void {
  let best: DragOut | null = null;
  let bestDepth = -1;
  for (const source of sources) {
    let depth = 0;
    for (let node = source.node.parent; node !== null; node = node.parent) {
      depth++;
    }
    if (depth > bestDepth) {
      best = source;
      bestDepth = depth;
    }
  }
  session.out = best;
}
