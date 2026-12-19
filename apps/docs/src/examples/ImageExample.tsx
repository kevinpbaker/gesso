import { percent, DefaultImageResolver, type ImageResolver, type UiChild, type UiImage } from 'gesso-core';
import { Image } from 'gesso-components';
import { internalState, Show } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

// #region resolver
/** The colour each photo's pot is painted in, by file. A file not here fails, as a missing photo would. */
const PHOTOS: Readonly<Record<string, string>> = {
  'photos/speckled-mug.jpg': '#c9b79c',
  'photos/fog-bowl.jpg': '#9fb3bf'
};

/**
 * A product photo, painted rather than fetched: a pot on a studio
 * shelf, 240 by 180, which is what `createImageBitmap` would have made
 * of a downloaded JPEG. Under a spec there is no `OffscreenCanvas`, so
 * a stub with the size stands in.
 */
async function photo(source: string): Promise<UiImage> {
  const size = { width: 240, height: 180 };
  const canvas = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(size.width, size.height);
  const context = canvas?.getContext('2d') ?? null;
  if (canvas === null || context === null) {
    return { ...size, close: () => {} } as unknown as UiImage;
  }
  context.fillStyle = '#efe8de';
  context.fillRect(0, 0, size.width, size.height);
  context.fillStyle = '#d8cbb8';
  context.fillRect(0, 130, size.width, 50);
  context.fillStyle = PHOTOS[source] ?? '#999999';
  context.beginPath();
  context.moveTo(80, 50);
  context.lineTo(160, 50);
  context.lineTo(148, 140);
  context.lineTo(92, 140);
  context.closePath();
  context.fill();
  return canvas.transferToImageBitmap();
}

/**
 * The resolver every `Image` on this page is served by:
 * `DefaultImageResolver` with its fetch and decode replaced, so nothing
 * goes to the network. Everything in front of those two is the real
 * resolver: one decode per source, however many pictures name it.
 */
export function photoResolver(): ImageResolver {
  return new DefaultImageResolver({
    fetch: source =>
      source in PHOTOS ? Promise.resolve(new Blob([source])) : Promise.reject(new Error(`'${source}' was not found.`)),
    decode: async blob => photo(await blob.text())
  });
}
// #endregion resolver

function product(name: string): Product {
  const found = juniper.products.find(candidate => candidate.name === name);
  if (found === undefined) {
    throw new Error(`No product named ${name}.`);
  }
  return found;
}

const MUG = product('Speckled mug');
const BOWL = product('Fog bowl');
const PLANTER = product('Moss planter');

// #region image
/** A product tile: a square photo, cropped to fill, and what to say when there is no photo. */
function ProductTile(item: Product, src: string): UiChild {
  const failed = internalState(false);
  return (
    <column gap={4} width={92}>
      <Image
        src={src}
        alt={item.name}
        width={92}
        height={92}
        borderRadius={8}
        onState={state => (failed.value = state === 'failed')}
      />
      <text text={item.name} textStyle="bodySmall" maxLines={1} textOverflow="ellipsis" />
      <Show when={failed}>{() => <text text="No photo yet" textStyle="bodySmall" color="textMuted" />}</Show>
      <text text={formatMoney(item.priceCents)} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}

/**
 * The shop's product grid, and the Fog bowl's photo again below it,
 * whole, as the product page shows it. The tile and the large photo
 * name one file, so they share one decode.
 */
export function ProductPhotos(): UiChild {
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={12}>
        {ProductTile(MUG, 'photos/speckled-mug.jpg')}
        {ProductTile(BOWL, 'photos/fog-bowl.jpg')}
        {ProductTile(PLANTER, 'photos/moss-planter.jpg')}
      </row>
      <Image
        src="photos/fog-bowl.jpg"
        alt={`${BOWL.name}, the whole photo`}
        objectFit="contain"
        width={percent(100)}
        height={140}
        borderRadius={8}
      />
    </column>
  );
}
// #endregion image
