import type { UiDragOffer, UiDragOutMessage, UiDropEffect } from 'gesso-core';

import type { NativeHost, NativeResult } from './native';

/** What the runtime tells the shell about dragging out; see `GessoRuntime.onDragOut`. */
export type DragOutRuntimeMessage =
  | { readonly type: 'dragOffer'; readonly offer: UiDragOffer | null }
  | { readonly type: 'dragAccepted'; readonly accepted: boolean };

/** The page's half of `dragOut`. */
export interface DragOutShell {
  hear(message: DragOutRuntimeMessage): void;
  dispose(): void;
}

/** A picture larger than this is not written into a document's HTML: it is a third larger there, and all in one string. */
const INLINE_BYTES = 4_000_000;
/** How long an address stays good after it was last offered: another application fetches what it was dropped at its leisure. */
const REVOKE_MS = 60_000;

/**
 * The page's half of `dragOut`: the platform's own drag, started from
 * the canvas.
 *
 * A browser starts a drag from an element that is `draggable`, and takes
 * the data in that element's `dragstart` and never after. The runtime is
 * a message away, so it says ahead of time what the pointer is over, and
 * the canvas is draggable for as long as that is something. The rest of
 * the time a press on it is the canvas's own.
 *
 * What a file needs differs by engine, and none has the whole of it:
 *
 *   - Chromium on Windows and macOS takes one file as `DownloadURL`, and
 *     fetches it from this page once it is dropped.
 *   - No engine lets a page put any other file in a drag. All of them
 *     carry an `<img>` out as the picture it shows, so a picture is
 *     dragged from one, laid unseen over the canvas where its source is.
 *   - In a desktop window the process outside it can have the files on
 *     disk first (`stageFiles`). WebKitGTK takes such a file by its
 *     address, and on macOS and Windows that process runs the drag
 *     (`dragFiles`), with as many files as there are.
 */
export function attachDragOut(
  canvas: HTMLCanvasElement,
  post: (message: UiDragOutMessage) => void,
  native: () => Promise<NativeHost>
): DragOutShell {
  const toLocal = (clientX: number, clientY: number): { x: number; y: number } => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  };
  const document = canvas.ownerDocument;
  const window = document.defaultView!;
  const agent = window.navigator.userAgent;
  const webKit = /AppleWebKit/.test(agent) && !/Chrom/.test(agent);

  let offer: UiDragOffer | null = null;
  let accepted = false;
  /** The drag under way, and an offer that came during it. */
  let dragging: UiDragOffer | null = null;
  let held: { readonly offer: UiDragOffer | null } | null = null;
  /** The first file's address, for a browser to fetch it from. */
  let address: string | null = null;
  /** The first file as a picture in a document's HTML. */
  let inline: string | null = null;
  /** The files on disk, by the process outside a desktop window. */
  let staged: readonly string[] | null = null;
  let picture: HTMLImageElement | null = null;
  /** What the pointer carries: a picture of the source, or its name until there is one. */
  let ghost: HTMLElement | null = null;
  let pointer = { pointerId: 1, pointerType: 'mouse' };
  let forgetPress: (() => void) | null = null;

  /** Where files leave through the process outside the window, and by which system's rules. */
  let desktop: { readonly host: NativeHost; readonly platform: string } | null = null;
  const reached = native().then(async host => {
    const { capabilities } = await host.perform({ op: 'capabilities' });
    if (capabilities?.dragFiles === true) {
      desktop = { host, platform: capabilities.platform };
    }
  });

  const clear = (): void => {
    offer = null;
    canvas.draggable = false;
    accepted = false;
    inline = null;
    staged = null;
    picture?.remove();
    picture = null;
    ghost?.remove();
    ghost = null;
    if (address !== null) {
      const old = address;
      address = null;
      setTimeout(() => URL.revokeObjectURL(old), REVOKE_MS);
    }
  };

  const take = (next: UiDragOffer | null): void => {
    if (next !== null && next.id === offer?.id) {
      offer = next;
      carry(next);
      return;
    }
    clear();
    if (next === null) {
      return;
    }
    offer = next;
    carry(next);
    if (next.files.length === 0) {
      canvas.draggable = true;
      return;
    }
    void reached
      .catch(() => {})
      .then(async () => {
        if (offer?.id !== next.id) {
          return;
        }
        if (desktop === null) {
          offerFile(next);
        } else {
          const files = await Promise.all(
            next.files.map(async file =>
              file.path === undefined
                ? { name: file.name, bytes: (await bytesOf(file.bytes)) ?? new Uint8Array() }
                : { name: file.name, path: file.path }
            )
          );
          const { files: there } = await desktop.host.perform({ op: 'stageFiles', files });
          if (offer?.id === next.id && there.length > 0) {
            staged = there.flatMap(file => file.path ?? []);
          }
        }
        // Without its files it may have something else to say.
        if (offer?.id === next.id) {
          canvas.draggable = true;
        }
      });
  };

  /** A file as a browser can take one. */
  const offerFile = (next: UiDragOffer): void => {
    const file = next.files.find(({ bytes }) => bytes !== undefined);
    if (file === undefined) {
      return;
    }
    const bytes = file.bytes!;
    address = URL.createObjectURL(bytes);
    if (!file.mediaType.startsWith('image/')) {
      return;
    }
    if (next.html === undefined && bytes.size <= INLINE_BYTES) {
      const reader = new FileReader();
      reader.onload = () => {
        if (offer?.id === next.id) {
          inline = reader.result as string;
        }
      };
      reader.readAsDataURL(bytes);
    }
    const image = document.createElement('img');
    image.src = address;
    image.alt = file.name;
    image.draggable = true;
    // Focus goes on to the canvas, which the press was meant for.
    image.tabIndex = -1;
    image.setAttribute('aria-hidden', 'true');
    const at = canvas.getBoundingClientRect();
    Object.assign(image.style, {
      position: 'fixed',
      left: `${at.left + next.box.x}px`,
      top: `${at.top + next.box.y}px`,
      width: `${next.box.width}px`,
      height: `${next.box.height}px`,
      opacity: '0',
      zIndex: '2147483646',
      cursor: canvas.style.cursor
    } satisfies Partial<CSSStyleDeclaration>);
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
      image.addEventListener(type, event => {
        canvas.dispatchEvent(new PointerEvent(type, event));
        if (type === 'pointerdown') {
          // Taken back from the canvas, which captures what is pressed on it: a drag starts from what has the pointer.
          image.setPointerCapture(event.pointerId);
        }
        image.style.cursor = canvas.style.cursor;
      });
    }
    image.addEventListener('wheel', event => {
      if (!canvas.dispatchEvent(new WheelEvent('wheel', event))) {
        event.preventDefault();
      }
    });
    image.addEventListener('contextmenu', event => event.preventDefault());
    // Not at once: Chromium and WebKit start no drag from a press that the focus was moved during.
    image.addEventListener('focus', () => setTimeout(() => canvas.focus({ preventScroll: true })));
    image.addEventListener('dragstart', onStart);
    image.addEventListener('dragend', onEnd);
    document.body.appendChild(image);
    picture = image;
  };

  /** What the pointer is to carry has to be on the page, and drawn, before the drag starts. */
  const carry = (next: UiDragOffer): void => {
    if (next.picture === undefined) {
      const chip = document.createElement('div');
      chip.textContent = (next.files[0]?.name ?? next.text ?? next.url ?? '').slice(0, 60);
      Object.assign(chip.style, {
        padding: '6px 10px',
        borderRadius: '6px',
        font: '13px system-ui, sans-serif',
        whiteSpace: 'nowrap',
        background: 'Canvas',
        color: 'CanvasText'
      } satisfies Partial<CSSStyleDeclaration>);
      show(chip);
      return;
    }
    const image = document.createElement('img');
    const source = URL.createObjectURL(next.picture);
    image.onload = () => {
      URL.revokeObjectURL(source);
      if (offer?.id === next.id && dragging === null) {
        show(image);
      }
    };
    image.style.width = `${next.box.width}px`;
    image.style.height = `${next.box.height}px`;
    image.src = source;
  };
  const show = (element: HTMLElement): void => {
    ghost?.remove();
    ghost = element;
    element.setAttribute('aria-hidden', 'true');
    Object.assign(element.style, { position: 'fixed', left: '-10000px', top: '0', pointerEvents: 'none' });
    document.body.appendChild(element);
  };

  const fill = (data: DataTransfer, from: UiDragOffer): void => {
    const { text, url, files } = from;
    const file = files[0];
    if (address !== null && file !== undefined) {
      // The name ends at the first colon, and is a name: no folders.
      data.setData('DownloadURL', `${file.mediaType}:${file.name.replace(/[:/\\]/g, '-')}:${address}`);
    }
    if (staged !== null) {
      // WebKitGTK. It reads the addresses of several files as one that leads nowhere.
      data.setData('text/uri-list', fileUrl(staged[0]!));
    } else if (url !== undefined) {
      data.setData('text/uri-list', url);
      // Firefox's own, which also has a title.
      data.setData('text/x-moz-url', `${url}\n${text ?? url}`);
    } else if (picture !== null) {
      // The address of the picture here, which leads nowhere from elsewhere.
      data.clearData('text/uri-list');
    }
    const plain = text ?? url;
    if (plain !== undefined) {
      data.setData('text/plain', plain);
    }
    const html =
      from.html ??
      (inline !== null
        ? `<img src="${inline}" alt="${escaped(file!.name)}">`
        : url !== undefined
          ? `<a href="${escaped(url)}">${escaped(text ?? url)}</a>`
          : undefined);
    if (html !== undefined) {
      data.setData('text/html', html);
    }
  };

  function onStart(event: DragEvent): void {
    const data = event.dataTransfer;
    if (offer === null || data === null) {
      return;
    }
    const from = offer;
    const at = toLocal(event.clientX, event.clientY);
    if (staged !== null && desktop!.platform !== 'linux') {
      event.preventDefault();
      begin(from, at);
      const { x, y, width, height } = from.box;
      void bytesOf(from.picture)
        .then(png =>
          desktop!.host.perform({
            op: 'dragFiles',
            paths: staged!,
            ...(png === undefined ? {} : { picture: { png, width, height, x: at.x - x, y: at.y - y } })
          })
        )
        .then(result => ended(result.outcome === 'ok' ? effectOf(result) : 'none'));
      return;
    }
    // A file is there to be copied: what a shortcut to it would lead to is not kept.
    data.effectAllowed = from.files.length > 0 ? 'copy' : 'copyLink';
    // WebKit carries a picture out itself, and only where the page has put nothing in the drag.
    if (!(webKit && event.currentTarget === picture)) {
      fill(data, from);
    }
    if (ghost !== null) {
      const drawn = ghost.tagName === 'IMG';
      data.setDragImage(ghost, drawn ? at.x - from.box.x : -12, drawn ? at.y - from.box.y : -12);
    }
    begin(from, at);
  }

  const begin = (from: UiDragOffer, at: { x: number; y: number }): void => {
    dragging = from;
    accepted = false;
    // The press is the platform's now. WebKit does not say so.
    canvas.dispatchEvent(new PointerEvent('pointercancel', { ...pointer, bubbles: true }));
    post({ type: 'dragOut', id: from.id, phase: 'start', ...at });
    const image = picture;
    if (image !== null) {
      // So that the drag can pass over where it came from. Not at once, which would call it off.
      setTimeout(() => (image.style.pointerEvents = 'none'));
    }
  };

  function onEnd(event: DragEvent): void {
    ended((event.dataTransfer?.dropEffect as UiDropEffect | undefined) ?? 'none');
  }

  const ended = (effect: UiDropEffect | null): void => {
    if (dragging === null) {
      return;
    }
    const { id } = dragging;
    dragging = null;
    hearLostPress();
    if (held !== null) {
      take(held.offer);
      held = null;
    } else if (picture !== null) {
      picture.style.pointerEvents = '';
    }
    post({ type: 'dragOut', id, phase: 'end', effect });
  };

  /**
   * WebKit loses the release that ends a drag, and takes the next press
   * for a second button under the first: a `mousedown`, and no
   * `pointerdown`. The canvas listens for that one, so it is given one.
   */
  const hearLostPress = (): void => {
    forgetPress?.();
    const onMouseDown = (event: MouseEvent): void => {
      forgetPress?.();
      event.target?.dispatchEvent(
        new PointerEvent('pointerdown', {
          ...pointer,
          bubbles: true,
          cancelable: true,
          composed: true,
          isPrimary: true,
          button: event.button,
          buttons: event.buttons,
          pressure: 0.5,
          clientX: event.clientX,
          clientY: event.clientY,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey
        })
      );
    };
    const heard = (): void => forgetPress?.();
    forgetPress = () => {
      forgetPress = null;
      document.removeEventListener('pointerdown', heard, { capture: true });
      document.removeEventListener('mousedown', onMouseDown, { capture: true });
    };
    document.addEventListener('pointerdown', heard, { capture: true });
    document.addEventListener('mousedown', onMouseDown, { capture: true });
  };

  /**
   * The drag over this application's own canvas. Heard before the canvas
   * hears it, which would take files the application itself is carrying
   * for files from the desktop.
   */
  const onSurface = (event: DragEvent): void => {
    if (dragging === null || event.target !== canvas) {
      return;
    }
    event.stopPropagation();
    const about = { type: 'dragOut', id: dragging.id } as const;
    if (event.type === 'dragleave') {
      accepted = false;
      post({ ...about, phase: 'leave' });
      return;
    }
    if (event.type === 'drop') {
      event.preventDefault();
      post({ ...about, phase: 'drop', ...toLocal(event.clientX, event.clientY) });
      return;
    }
    if (accepted) {
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
    }
    post({ ...about, phase: 'over', ...toLocal(event.clientX, event.clientY) });
  };

  const onPress = (event: PointerEvent): void => {
    pointer = { pointerId: event.pointerId, pointerType: event.pointerType };
  };

  const SURFACE = ['dragenter', 'dragover', 'dragleave', 'drop'] as const;
  for (const type of SURFACE) {
    document.addEventListener(type, onSurface, { capture: true });
  }
  canvas.addEventListener('pointerdown', onPress);
  canvas.addEventListener('dragstart', onStart);
  canvas.addEventListener('dragend', onEnd);

  return {
    hear(message) {
      if (message.type === 'dragAccepted') {
        accepted = message.accepted;
      } else if (dragging === null) {
        take(message.offer);
      } else {
        held = message;
      }
    },
    dispose() {
      clear();
      forgetPress?.();
      for (const type of SURFACE) {
        document.removeEventListener(type, onSurface, { capture: true });
      }
      canvas.removeEventListener('pointerdown', onPress);
      canvas.removeEventListener('dragstart', onStart);
      canvas.removeEventListener('dragend', onEnd);
    }
  };
}

/** What the process outside the window said became of the files, or null when the system told it nothing. */
function effectOf({ action }: NativeResult): UiDropEffect | null {
  return action === 'copy' || action === 'link' || action === 'none' ? action : null;
}

async function bytesOf(blob: Blob | undefined): Promise<Uint8Array | undefined> {
  return blob === undefined ? undefined : new Uint8Array(await blob.arrayBuffer());
}

function escaped(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/** The address of a file by its path, on a system whose paths start with a slash. */
function fileUrl(path: string): string {
  return `file://${path.split('/').map(encodeURIComponent).join('/')}`;
}
