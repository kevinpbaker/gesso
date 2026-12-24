import type { AudioAction, AudioMetadata, AudioRequest, AudioSample, AudioStatus } from './AudioService';
import { epochNow } from './worker/RenderWorkerProtocol';

/**
 * The part of `HTMLAudioElement` the sink drives. Narrow so a spec can
 * stand one in with a plain `EventTarget`.
 */
export interface AudioElementLike extends EventTarget {
  src: string;
  currentTime: number;
  volume: number;
  playbackRate: number;
  loop: boolean;
  preload: string;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly buffered: { readonly length: number; start(index: number): number; end(index: number): number };
  readonly error: { readonly code: number; readonly message?: string } | null;
  play(): Promise<void>;
  pause(): void;
  load(): void;
}

/** The part of the Media Session API the sink uses; absent on browsers without it. */
export interface MediaSessionLike {
  metadata: unknown;
  playbackState: 'none' | 'paused' | 'playing';
  setActionHandler(action: string, handler: ((details: { seekTime?: number }) => void) | null): void;
}

export interface AudioSinkOutput {
  /** The element's state, whenever it changes and about once a second while playing. */
  sample(sample: AudioSample): void;
  /** What the platform's media controls asked for. */
  action(action: AudioAction): void;
}

export interface AudioSinkOptions {
  /** Injectable for specs; `new Audio()` by default. */
  readonly createElement?: () => AudioElementLike;
  /** Injectable for specs; `navigator.mediaSession` by default, when the browser has one. */
  readonly mediaSession?: MediaSessionLike | null;
  /** Milliseconds between samples while playing. */
  readonly sampleEveryMs?: number;
}

const DEFAULT_SAMPLE_EVERY_MS = 1000;

/**
 * How long after its end an element may have lost its player, in ms.
 *
 * WebKitGTK gives up the player of a sound that ended five minutes ago
 * and has not played since, wherever it was moved to meanwhile. The
 * element does not say so: from then on it claims to play and stays at
 * 0, and neither a pause nor a seek helps. A little less than its five
 * minutes, so that a player about to go is not begun on.
 */
const MAY_BE_GONE_MS = 4.5 * 60_000;

/** The element events that change what a sample would say. */
const SAMPLED_EVENTS = [
  'loadstart',
  'loadedmetadata',
  'durationchange',
  'canplay',
  'playing',
  'play',
  'pause',
  'seeking',
  'seeked',
  'waiting',
  'stalled',
  'ended',
  'error',
  'progress',
  'emptied',
  'ratechange'
] as const;

/**
 * The shell's audio element, behind the `AudioRequest` messages.
 *
 * This is the one piece of sound that genuinely cannot run anywhere
 * else: an element that plays needs a window. Everything that could be
 * a decision is not here. The sink loads what it is told, plays and
 * pauses when told, and reports what the element is doing; which track
 * that is, and what comes next, is the render thread's `AudioService`
 * and the application above it. The thread model holds the shell to
 * "what genuinely cannot run anywhere else", and this is the audio
 * equivalent of forwarding a pointer event.
 *
 * Media Session is here for the same reason: `navigator.mediaSession`
 * is main-thread only, and it is what puts the title on the OS overlay
 * and makes the hardware keys work. Play and pause from those keys act
 * on the element directly and come back as samples; next and previous
 * are forwarded as actions, because an element has no idea what a
 * playlist is.
 */
export class AudioSink {
  /**
   * The element that is playing, and a spare that may be holding the
   * next track.
   *
   * Two rather than one because a gapless change needs the next track
   * already buffered when the current one ends, and an element cannot
   * buffer a second source. `preload` fills the spare; a `load` of the
   * source the spare is holding swaps them, so the gap between tracks
   * is the browser's and not this app's.
   *
   * Not readonly: swapping is the whole mechanism.
   */
  private element: AudioElementLike;
  private spare: AudioElementLike;
  /** What the spare has been asked to hold, or '' when it holds nothing. */
  private prepared = '';
  private readonly session: MediaSessionLike | null;
  private readonly sampleEveryMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private waiting = false;
  /** Why the last play() was refused, reported on the next sample and then forgotten. */
  private refused: string | undefined;
  /** When the source last ended, until it plays again. See `MAY_BE_GONE_MS`. */
  private endedAt: number | null = null;
  /** Where the element was last asked to be since it ended. A lost player answers 0. */
  private movedTo = 0;
  /** What to do once a source loaded again is ready; null when none is. */
  private again: { seconds: number; play: boolean } | null = null;
  private readonly onEvent = (event: Event): void => this.handleEvent(event.type);

  constructor(
    private readonly out: AudioSinkOutput,
    options: AudioSinkOptions = {}
  ) {
    const create = options.createElement ?? (() => new Audio() as unknown as AudioElementLike);
    this.element = create();
    this.element.preload = 'auto';
    this.spare = create();
    this.spare.preload = 'auto';
    this.session =
      options.mediaSession !== undefined
        ? options.mediaSession
        : typeof navigator !== 'undefined' && 'mediaSession' in navigator
          ? (navigator.mediaSession as unknown as MediaSessionLike)
          : null;
    this.sampleEveryMs = options.sampleEveryMs ?? DEFAULT_SAMPLE_EVERY_MS;
    for (const type of SAMPLED_EVENTS) {
      this.element.addEventListener(type, this.onEvent);
    }
    this.bindSession();
  }

  handle(request: AudioRequest): void {
    switch (request.type) {
      case 'load':
        this.endedAt = null;
        this.again = null;
        // The spare is holding exactly this: swap to it rather than
        // fetching the same bytes twice, which is what makes the change
        // gapless.
        if (this.prepared !== '' && this.prepared === request.src) {
          this.swap();
        } else {
          this.element.src = request.src;
          this.element.load();
        }
        // A new source starts at normal speed and does not loop, on
        // either element: the spare may have been playing something
        // else at another rate before it was a spare.
        this.element.playbackRate = 1;
        this.element.loop = false;
        this.waiting = true;
        if (request.autoplay) {
          this.play();
        } else {
          this.emit();
        }
        return;
      case 'preload':
        this.preload(request.src);
        return;
      case 'play':
        this.play();
        return;
      case 'pause':
        this.pause();
        return;
      case 'seek':
        this.seek(request.seconds);
        return;
      case 'volume':
        this.element.volume = request.level;
        return;
      case 'rate':
        this.element.playbackRate = request.rate;
        return;
      case 'loop':
        this.element.loop = request.loop;
        return;
      case 'metadata':
        this.setMetadata(request.metadata);
        return;
    }
  }

  /**
   * Asks the spare element to start buffering a source.
   *
   * Idempotent, because the application worker resolves the next url
   * whenever the queue moves and will often ask for the same one twice.
   * An empty source clears the spare, which is what happens when the
   * queue is at its end.
   */
  private preload(src: string): void {
    if (src === this.prepared) {
      return;
    }
    this.prepared = src;
    if (src === '') {
      this.spare.pause();
      this.spare.src = '';
      return;
    }
    // The volume has to travel, or a swap is a jump in loudness.
    this.spare.volume = this.element.volume;
    this.spare.src = src;
    this.spare.load();
  }

  /**
   * Makes the spare the element that plays.
   *
   * The listeners move with the role rather than sitting on both, so a
   * spare quietly buffering never emits a sample and the application
   * hears one timeline. The element that steps aside is emptied so it
   * holds no bytes while it waits to be the spare again.
   */
  private swap(): void {
    for (const type of SAMPLED_EVENTS) {
      this.element.removeEventListener(type, this.onEvent);
    }
    const previous = this.element;
    this.element = this.spare;
    this.spare = previous;
    this.prepared = '';
    this.spare.pause();
    this.spare.src = '';
    for (const type of SAMPLED_EVENTS) {
      this.element.addEventListener(type, this.onEvent);
    }
  }

  dispose(): void {
    this.stopTimer();
    for (const type of SAMPLED_EVENTS) {
      this.element.removeEventListener(type, this.onEvent);
    }
    this.element.pause();
    this.element.src = '';
    this.spare.pause();
    this.spare.src = '';
    if (this.session !== null) {
      for (const action of ['play', 'pause', 'previoustrack', 'nexttrack', 'seekto']) {
        try {
          this.session.setActionHandler(action, null);
        } catch {
          // A browser that does not know the action throws; nothing to undo.
        }
      }
      this.session.metadata = null;
      this.session.playbackState = 'none';
    }
  }

  private pause(): void {
    if (this.again !== null) {
      this.again.play = false;
    }
    this.element.pause();
  }

  private seek(seconds: number): void {
    this.movedTo = seconds;
    this.loadIfGone();
    if (this.again !== null) {
      this.again.seconds = seconds;
      return;
    }
    this.element.currentTime = seconds;
  }

  /**
   * Loads the source again when its player may be gone. An element with
   * something buffered still has its player, which spares the browsers
   * that keep it from fetching twice.
   */
  private loadIfGone(): void {
    const { element } = this;
    if (this.endedAt === null || performance.now() - this.endedAt < MAY_BE_GONE_MS || element.buffered.length > 0) {
      return;
    }
    this.endedAt = null;
    this.again = { seconds: this.movedTo, play: false };
    this.waiting = true;
    // Loading puts the speed back to normal.
    const rate = element.playbackRate;
    element.load();
    element.playbackRate = rate;
  }

  /** The source loaded again is ready: it goes where it was asked to be. */
  private takeUp(): void {
    const again = this.again;
    if (again === null) {
      return;
    }
    this.again = null;
    this.element.currentTime = again.seconds;
    if (again.play) {
      this.play();
    }
  }

  private play(): void {
    this.refused = undefined;
    this.loadIfGone();
    if (this.again !== null) {
      // Played before it is ready, WebKitGTK takes the sound to be as long as what it has played.
      this.again.play = true;
      return;
    }
    const started = this.element.play();
    // A browser may refuse a play that no gesture authorised; the
    // element stays paused and the sample says why, so the screen can
    // show a paused player rather than one that claims to be playing.
    started?.catch((error: unknown) => {
      this.waiting = false;
      this.refused = error instanceof Error ? error.name : String(error);
      this.emit();
    });
  }

  private handleEvent(type: string): void {
    if (type === 'ended') {
      this.endedAt = performance.now();
      this.movedTo = 0;
    } else if (type === 'playing') {
      this.endedAt = null;
    } else if (type === 'canplay') {
      this.takeUp();
    } else if (type === 'error') {
      this.again = null;
    }
    switch (type) {
      case 'loadstart':
      case 'waiting':
      case 'stalled':
        this.waiting = true;
        break;
      case 'canplay':
      case 'playing':
      case 'pause':
      case 'ended':
      case 'error':
      case 'emptied':
        // One being loaded again is not there until it can play.
        this.waiting = this.again !== null;
        break;
      default:
        break;
    }
    this.emit();
  }

  private status(): AudioStatus {
    const element = this.element;
    if (element.error !== null) {
      return 'error';
    }
    if (element.src === '' || element.src === undefined) {
      return 'idle';
    }
    if (element.ended) {
      return 'ended';
    }
    if (element.paused) {
      return this.waiting && this.refused === undefined ? 'loading' : 'paused';
    }
    return this.waiting ? 'loading' : 'playing';
  }

  private emit(): void {
    const element = this.element;
    const status = this.status();
    const error =
      status === 'error' ? (element.error?.message ?? `media error ${element.error?.code ?? ''}`.trim()) : this.refused;
    this.out.sample({
      status,
      position: this.again?.seconds ?? element.currentTime,
      duration: element.duration,
      buffered: bufferedEnd(element),
      at: epochNow(),
      rate: element.playbackRate,
      ...(error === undefined ? {} : { error })
    });
    if (this.session !== null) {
      this.session.playbackState = status === 'playing' ? 'playing' : status === 'idle' ? 'none' : 'paused';
    }
    if (status === 'playing') {
      this.startTimer();
    } else {
      this.stopTimer();
    }
  }

  private startTimer(): void {
    if (this.timer !== null) {
      return;
    }
    this.timer = setInterval(() => this.emit(), this.sampleEveryMs);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private setMetadata(metadata: AudioMetadata | null): void {
    if (this.session === null) {
      return;
    }
    if (metadata === null || typeof MediaMetadata === 'undefined') {
      this.session.metadata = null;
      return;
    }
    this.session.metadata = new MediaMetadata({
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album ?? '',
      artwork: metadata.artwork === undefined ? [] : [{ src: metadata.artwork }]
    });
  }

  private bindSession(): void {
    const session = this.session;
    if (session === null) {
      return;
    }
    const bind = (action: string, handler: (details: { seekTime?: number }) => void): void => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Not every browser knows every action.
      }
    };
    bind('play', () => {
      this.play();
      this.out.action('play');
    });
    bind('pause', () => {
      this.pause();
      this.out.action('pause');
    });
    bind('previoustrack', () => this.out.action('previous'));
    bind('nexttrack', () => this.out.action('next'));
    bind('seekto', details => {
      if (details.seekTime !== undefined) {
        this.seek(details.seekTime);
      }
    });
  }
}

/** The end of the buffered range the play head is in, or the head itself when nothing is buffered there. */
function bufferedEnd(element: AudioElementLike): number {
  const ranges = element.buffered;
  const at = element.currentTime;
  for (let index = 0; index < ranges.length; index++) {
    if (ranges.start(index) <= at && at <= ranges.end(index)) {
      return ranges.end(index);
    }
  }
  return at;
}
