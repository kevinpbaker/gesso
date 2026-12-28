import { linearGradient, percent, type PaintBox, type PaintSurface, type UiChild, type UiPaint } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState, NativeService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { brandLightTheme } from './brandTheme';
import { formatMoney, juniper, type Product } from './sample';

export const LABELLED: Product = juniper.products.find(product => product.name === 'Fog bowl')!;

const GLAZE = linearGradient(Math.PI, [{ color: '#c9d3dc' }, { color: '#7d8fa3' }]);

/** A bowl from the side, drawn by a painter, so the file has its outline and not a picture of it. */
const bowl: UiPaint = {
  inputs: [],
  draw(surface: PaintSurface, box: PaintBox) {
    const { width, height } = box;
    surface.beginPath();
    surface.moveTo(0, height * 0.2);
    surface.lineTo(width, height * 0.2);
    surface.bezierCurveTo(width, height * 0.7, width * 0.7, height * 0.9, width * 0.62, height * 0.9);
    surface.lineTo(width * 0.38, height * 0.9);
    surface.bezierCurveTo(width * 0.3, height * 0.9, 0, height * 0.7, 0, height * 0.2);
    surface.closePath();
    surface.fillGradient(GLAZE, 0, 0, width, height);
    surface.fill();
  }
};

// #region label
/** The card that stands on the shelf: paper, so light whatever the window is. */
function ShelfLabel(inputs: Inputs<{ product: Product }>): UiChild {
  const { product } = inputs;

  return (
    <row
      theme={brandLightTheme}
      gap={16}
      padding={16}
      y="center"
      backgroundColor="surface"
      borderWidth={1}
      borderColor="border"
      borderRadius={10}>
      <paint width={64} height={48} paint={bowl} />
      <column gap={2} flexGrow={1}>
        <text text={computed(() => product.value.name)} textStyle="title" color="text" />
        <text text={computed(() => `${product.value.glaze} glaze`)} textStyle="bodySmall" color="textMuted" />
      </column>
      <text text={computed(() => formatMoney(product.value.priceCents))} textStyle="title" color="text" />
    </row>
  );
}
// #endregion label

// #region save
/** Saves the label as an SVG file, drawn from the same component as the window's. */
export function PrintLabel(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const native = ctx.inject(NativeService);
  const outcome = internalState<string | null>(null);

  const save = async () => {
    const { exportSvg } = await import('gesso-framework/export');
    const { svg } = await exportSvg(<ShelfLabel product={LABELLED} />, { width: 320, title: 'Fog bowl shelf label' });
    const saved = await native.saveFile({ name: 'fog-bowl.svg', contents: svg });
    outcome.value = saved.outcome === 'ok' ? 'Saved' : saved.outcome === 'cancelled' ? null : 'Could not save the file';
  };

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)}>
      <ShelfLabel product={LABELLED} />
      <row gap={12} y="center">
        <Button label="Save as SVG" variant="filled" tone="accent" onClick={() => void save()} />
        <Show when={computed(() => outcome.value !== null)}>
          {() => <text text={computed(() => outcome.value ?? '')} color="textMuted" />}
        </Show>
      </row>
    </column>
  );
}
// #endregion save
