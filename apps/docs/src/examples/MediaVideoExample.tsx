import { percent, type UiChild, type UiVideoSurface, type VideoPlayback, type VideoResolver } from 'gesso-core';
import { Button, Video } from 'gesso-components';
import { internalState, Show } from 'gesso-framework';

import { isStill } from '../still';
import { formatMoney, juniper, type Product } from './sample';

export const MUG: Product = juniper.products.find(product => product.name === 'Speckled mug')!;

/** The clip's name. A resolver may read any string it likes as a source; this one is a file name. */
export const CLIP = 'speckled-mug-wheel.mp4';

const FRAME_COUNT = 24;
/** Twelve frames a second: what the playback reports as `frameDurationMs`. */
export const FRAME_MS = 1000 / 12;
const WIDTH = 320;
const HEIGHT = 180;

// #region playback
/** The surface as its producer sees it: one object for the whole clip, a new frame and version each time. */
interface MutableSurface {
  frame: ImageBitmap | null;
  version: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A clip drawn on the spot instead of decoded: the mug turning on the
 * wheel. It meets the whole `VideoPlayback` contract that a decoder
 * meets, so everything above it is the framework's own machinery.
 */
class WheelPlayback implements VideoPlayback {
  readonly width = WIDTH;
  readonly height = HEIGHT;
  readonly duration = (FRAME_COUNT * FRAME_MS) / 1000;
  readonly frameDurationMs = FRAME_MS;
  positionMs = 0;

  private readonly mutable: MutableSurface = { frame: null, version: 0, width: WIDTH, height: HEIGHT };
  private readonly canvas = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(WIDTH, HEIGHT);
  private index = -1;

  get surface(): UiVideoSurface {
    return this.mutable;
  }

  /** Shows the frame due at a position, and says whether the picture changed. Nothing here runs on a clock. */
  present(positionMs: number): boolean {
    this.positionMs = Math.max(0, positionMs);
    const next = Math.floor(this.positionMs / FRAME_MS) % FRAME_COUNT;
    if (next === this.index) {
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
    context.fillStyle = 'hsl(28 18% 24%)';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = 'hsl(30 6% 58%)';
    context.beginPath();
    context.ellipse(160, 150, 112, 18, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'hsl(38 30% 82%)';
    context.fillRect(112, 58, 96, 88);
    context.fillStyle = 'hsl(30 20% 32%)';
    for (let speck = 0; speck < 14; speck++) {
      const x = 160 + Math.sin(turn + speck * 0.9) * 44;
      if (Math.cos(turn + speck * 0.9) > 0) {
        context.fillRect(x, 66 + ((speck * 23) % 72), 3, 3);
      }
    }
    const handle = Math.sin(turn);
    if (Math.cos(turn) > -0.2) {
      context.strokeStyle = 'hsl(38 30% 76%)';
      context.lineWidth = 8;
      context.beginPath();
      context.ellipse(160 + handle * 58, 100, 12 * Math.abs(Math.cos(turn)) + 2, 22, 0, 0, Math.PI * 2);
      context.stroke();
    }
    return this.canvas.transferToImageBitmap();
  }
}

/**
 * One playback per source, for every element that names it: the
 * guarantee `DefaultVideoResolver` makes for a file. The counts are
 * for the spec.
 */
export class WheelClipResolver implements VideoResolver {
  resolves = 0;
  releases = 0;
  private readonly playbacks = new Map<string, WheelPlayback>();

  resolve(source: string): Promise<VideoPlayback> {
    this.resolves++;
    let playback = this.playbacks.get(source);
    if (playback === undefined) {
      playback = new WheelPlayback();
      this.playbacks.set(source, playback);
    }
    return Promise.resolve(playback);
  }

  release(_source: string): void {
    // Kept, as the default resolver keeps a released playback: a
    // source that loses its last holder is often about to get another.
    this.releases++;
  }

  dispose(): void {
    this.playbacks.clear();
  }

  /** The playback for a source, for the spec. An application has no reason to reach for it. */
  playbackFor(source: string): VideoPlayback | undefined {
    return this.playbacks.get(source);
  }
}
// #endregion playback

// #region views
/**
 * A product page and the cart below it. Both `Video`s name one clip, so
 * they draw one playback; removing the cart line releases its hold and
 * the product clip plays on.
 */
export function MugWithCart(): UiChild {
  const inCart = internalState(true);
  // `isStill` is this site's screenshot flag. In an app, leave
  // `autoplay` out: a `Video` loops and plays by default.
  const autoplay = !isStill();

  return (
    <column gap={14} padding={16} width={percent(100)} height={percent(100)}>
      <Video
        src={CLIP}
        alt={`${MUG.name}, turning on the wheel`}
        width={percent(100)}
        height={150}
        borderRadius={8}
        autoplay={autoplay}
      />
      <Show when={inCart}>
        {() => (
          <row gap={12} y="center" padding={8} borderRadius="medium" backgroundColor="surface">
            <Video src={CLIP} width={64} height={40} borderRadius={6} autoplay={autoplay} />
            <column gap={2} flexGrow={1} flexShrink={1}>
              <text text={MUG.name} textStyle="label" />
              <text text={`1 × ${formatMoney(MUG.priceCents)}`} textStyle="bodySmall" color="textMuted" />
            </column>
            <Button label="Remove" variant="plain" size="small" onClick={() => (inCart.value = false)} />
          </row>
        )}
      </Show>
    </column>
  );
}
// #endregion views
