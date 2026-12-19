import { percent, type UiChild, type UiVideoSurface, type VideoPlayback, type VideoResolver } from 'gesso-core';
import { Video } from 'gesso-components';
import { internalState, Show } from 'gesso-framework';

import { isStill } from '../still';
import { formatMoney, juniper, type Product } from './sample';

// #region playback
/** The surface as its producer sees it: the same object, a new frame. */
interface MutableSurface {
  frame: ImageBitmap | null;
  version: number;
  readonly width: number;
  readonly height: number;
}

const FRAME_COUNT = 24;
const FRAME_MS = 100;

/**
 * A clip drawn on the spot, so this page fetches nothing: a pot turning
 * on the wheel, as a 24-frame loop.
 *
 * It is a real `VideoPlayback` and not a mock: one surface whose
 * identity never changes, a `version` that counts frames, and a
 * `present` that is a pure function of a position. That is the whole
 * contract a decoder has to meet. Under a spec there is no
 * `OffscreenCanvas`, so no frame is drawn and `frame` stays null; the
 * version still counts, which is what a spec can measure.
 */
class GeneratedPlayback implements VideoPlayback {
  readonly width = 240;
  readonly height = 135;
  readonly duration = (FRAME_COUNT * FRAME_MS) / 1000;
  readonly frameDurationMs = FRAME_MS;
  positionMs = 0;

  private readonly canvas: OffscreenCanvas | null =
    typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(240, 135);
  private readonly mutable: MutableSurface = { frame: null, version: 0, width: 240, height: 135 };
  private index = -1;

  constructor(private readonly hue: number) {}

  get surface(): UiVideoSurface {
    return this.mutable;
  }

  present(positionMs: number): boolean {
    this.positionMs = positionMs;
    const next = Math.floor(positionMs / FRAME_MS) % FRAME_COUNT;
    if (next === this.index) {
      // The picture did not change, so nothing asks for a paint.
      return false;
    }
    this.index = next;
    this.mutable.frame?.close();
    this.mutable.frame = this.draw(next);
    this.mutable.version++;
    return true;
  }

  onError(_listener: (error: unknown) => void): () => void {
    return () => {};
  }

  private draw(index: number): ImageBitmap | null {
    const context = this.canvas?.getContext('2d') ?? null;
    if (this.canvas === null || context === null) {
      return null;
    }
    const turn = (index / FRAME_COUNT) * Math.PI * 2;
    // The studio wall, the wheel head, the pot, and a streak of glaze
    // that goes round with it.
    context.fillStyle = `hsl(${this.hue} 25% 20%)`;
    context.fillRect(0, 0, this.width, this.height);
    context.fillStyle = 'hsl(30 8% 55%)';
    context.beginPath();
    context.ellipse(120, 112, 84, 14, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = `hsl(${this.hue} 30% 62%)`;
    context.beginPath();
    context.moveTo(78, 40);
    context.lineTo(162, 40);
    context.lineTo(146, 108);
    context.lineTo(94, 108);
    context.closePath();
    context.fill();
    context.fillStyle = `hsl(${this.hue} 45% 38%)`;
    const streak = 120 + Math.sin(turn) * 34;
    context.fillRect(streak - 5, 44, 10, 60);
    return this.canvas.transferToImageBitmap();
  }
}

/** The clips this shop has, by file, with the colour each pot is drawn in. */
const CLIP_HUES: Readonly<Record<string, number>> = {
  'speckled-mug.mp4': 36,
  'fog-bowl.mp4': 205,
  'glazing-class.mp4': 150
};

/**
 * One playback per source, shared by everything that names it.
 *
 * `DefaultVideoResolver` has this shape and adds the fetch, the
 * demuxer and `VideoDecoder`. A source it does not have rejects, which
 * is what a failed fetch or a thread without `VideoDecoder` looks like
 * to a `Video`.
 */
export class ClipResolver implements VideoResolver {
  private readonly clips = new Map<string, GeneratedPlayback>();

  resolve(source: string): Promise<VideoPlayback> {
    const hue = CLIP_HUES[source];
    if (hue === undefined) {
      return Promise.reject(new Error(`'${source}' was not found.`));
    }
    const existing = this.clips.get(source);
    if (existing !== undefined) {
      return Promise.resolve(existing);
    }
    const clip = new GeneratedPlayback(hue);
    this.clips.set(source, clip);
    return Promise.resolve(clip);
  }

  release(_source: string): void {
    // Kept, as the default resolver keeps a released playback: the
    // usual reason a source loses its last holder is a navigation that
    // is about to give it another.
  }

  dispose(): void {
    this.clips.clear();
  }
}
// #endregion playback

function product(name: string): Product {
  const found = juniper.products.find(candidate => candidate.name === name);
  if (found === undefined) {
    throw new Error(`No product named ${name}.`);
  }
  return found;
}

const MUG = product('Speckled mug');
const PLANTER = product('Moss planter');

// #region video
/** A product's looping clip, with what to say when the clip will not play. */
function ProductClip(item: Product, src: string): UiChild {
  const failed = internalState(false);
  return (
    <row gap={12} y="center">
      <Video
        src={src}
        alt={`${item.name}, turning on the wheel`}
        width={112}
        height={72}
        borderRadius={8}
        // `isStill` is this site's screenshot flag. In an app, leave
        // `autoplay` out: a `Video` loops and plays by default.
        autoplay={!isStill()}
        onState={state => (failed.value = state === 'failed')}
      />
      <column gap={2} flexShrink={1}>
        <text text={item.name} textStyle="label" />
        <text text={formatMoney(item.priceCents)} textStyle="bodySmall" color="textMuted" />
        <Show when={failed}>{() => <text text="Clip unavailable" textStyle="bodySmall" color="danger" />}</Show>
      </column>
    </row>
  );
}

/**
 * The shop's product page: a class clip with a transport, and two
 * products with a looping clip each. The second clip's file is missing.
 */
export function ProductClips(): UiChild {
  return (
    <column gap={14} padding={16} width={percent(100)} height={percent(100)}>
      <Video
        src="glazing-class.mp4"
        alt="Glazing class: dipping a bowl"
        width={percent(100)}
        height={150}
        borderRadius={8}
        autoplay={false}
        controls={{ alwaysVisible: true, fullscreen: false }}
      />
      {ProductClip(MUG, 'speckled-mug.mp4')}
      {ProductClip(PLANTER, 'moss-planter.mp4')}
    </column>
  );
}
// #endregion video
