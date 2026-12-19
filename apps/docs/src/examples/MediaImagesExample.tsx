import { DefaultImageResolver, percent, type UiChild, type UiImage } from 'gesso-core';
import { Image } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

export const MUG: Product = juniper.products.find(product => product.name === 'Speckled mug')!;

/** The mug's three photos: what the server would hold, by view. */
export const PHOTOS = [
  { src: 'photos/speckled-mug-front.jpg', alt: `${MUG.name}, from the front` },
  { src: 'photos/speckled-mug-side.jpg', alt: `${MUG.name}, from the side` },
  { src: 'photos/speckled-mug-top.jpg', alt: `${MUG.name}, from above` }
] as const;

/** A photo painted instead of decoded: a mug on a studio shelf, from one of three views. */
function paintPhoto(source: string): UiImage {
  const size = { width: 240, height: 180 };
  const canvas = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(size.width, size.height);
  const context = canvas?.getContext('2d') ?? null;
  if (canvas === null || context === null) {
    return { ...size, close: () => {} } as unknown as UiImage;
  }
  context.fillStyle = '#efe8de';
  context.fillRect(0, 0, size.width, size.height);
  context.fillStyle = '#d8cbb8';
  context.fillRect(0, 132, size.width, 48);
  context.fillStyle = '#cbb79a';
  if (source.endsWith('top.jpg')) {
    context.beginPath();
    context.ellipse(120, 92, 52, 52, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#8a7660';
    context.beginPath();
    context.ellipse(120, 92, 40, 40, 0, 0, Math.PI * 2);
    context.fill();
  } else {
    context.fillRect(84, 52, 72, 84);
    if (source.endsWith('side.jpg')) {
      context.strokeStyle = '#cbb79a';
      context.lineWidth = 9;
      context.beginPath();
      context.ellipse(162, 92, 14, 24, 0, -Math.PI / 2, Math.PI / 2);
      context.stroke();
    }
  }
  return canvas.transferToImageBitmap();
}

// #region resolver
/**
 * `DefaultImageResolver` with its fetch replaced, so nothing goes to the
 * network. Everything else is the real resolver: one fetch and one
 * decode per source, shared by every `Image` that names it. The counts
 * are for the spec.
 */
export function shopPhotoResolver(): DefaultImageResolver & { fetches: number; decodes: number } {
  const counts = { fetches: 0, decodes: 0 };
  const resolver = new DefaultImageResolver({
    capacity: 64,
    fetch: async source => {
      counts.fetches++;
      return new Blob([source]);
    },
    decode: async blob => {
      counts.decodes++;
      return paintPhoto(await blob.text());
    }
  });
  return Object.defineProperties(resolver, {
    fetches: { get: () => counts.fetches },
    decodes: { get: () => counts.decodes }
  }) as DefaultImageResolver & { fetches: number; decodes: number };
}
// #endregion resolver

// #region gallery
/**
 * A product gallery. The large photo and its thumbnail name one source,
 * so choosing a thumbnail shows a bitmap that is already decoded.
 */
export function MugGallery(): UiChild {
  const chosen = internalState(0);
  const photo = computed(() => PHOTOS[chosen.value]!);
  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <Image
        src={computed(() => photo.value.src)}
        alt={computed(() => photo.value.alt)}
        width={percent(100)}
        height={170}
        borderRadius={8}
      />
      <row gap={8}>
        <Each of={PHOTOS} by={view => view.src}>
          {(view, index) => (
            <button
              label={view.alt}
              onClick={() => (chosen.value = index)}
              cursor="pointer"
              borderRadius="small"
              borderWidth={2}
              borderColor={computed(() => (chosen.value === index ? 'primary' : 'border'))}>
              <Image src={view.src} width={56} height={42} borderRadius={2} />
            </button>
          )}
        </Each>
      </row>
      <row y="center" gap={8}>
        <text text={MUG.name} textStyle="title" flexGrow={1} />
        <text text={formatMoney(MUG.priceCents)} textStyle="bodyLarge" />
      </row>
    </column>
  );
}
// #endregion gallery
