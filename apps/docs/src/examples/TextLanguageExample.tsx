import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

const GLAZE = juniper.products.find(product => product.name === 'Tenmoku glaze')!;

/** The two stockists who sell the glaze, the language each shelf tag is in, and its copy there. */
export const STOCKISTS = {
  kyoto: {
    label: 'Kyoto',
    lang: 'ja',
    description: '鉄を多く含む黒褐色の釉薬。縁は柿色に変わります。'
  },
  taipei: {
    label: 'Taipei',
    lang: 'zh-Hant',
    description: '含鐵量高的黑褐色釉，邊緣會轉為柿色。'
  }
} as const;

type Stockist = keyof typeof STOCKISTS;

/** The glaze's name, the same characters in Japanese and in Chinese. */
export const NAME = '天目釉';

// #region tag
/**
 * A stockist's shelf tag. `lang` goes on each text in that language,
 * beside its role: the shared name is drawn in that language's forms.
 * The price is not in either language, so it names none.
 */
function ShelfTag(inputs: Inputs<{ lang: string; description: string }>): UiChild {
  return (
    <column
      gap={8}
      width={percent(100)}
      maxWidth={360}
      padding={16}
      borderRadius={10}
      borderWidth={1}
      borderColor="borderSubtle"
      backgroundColor="surface">
      <text text={NAME} lang={inputs.lang} textStyle="headline" />
      <text text={inputs.description} lang={inputs.lang} textStyle="body" color="textMuted" />
      <text text={formatMoney(GLAZE.priceCents)} textStyle="title" />
    </column>
  );
}
// #endregion tag

/** The tag as each stockist prints it. */
export function StockistTags(): UiChild {
  const stockist = internalState<Stockist>('kyoto');
  const lang = computed(() => STOCKISTS[stockist.value].lang);
  const description = computed(() => STOCKISTS[stockist.value].description);

  return (
    <column gap={14} x="center" width={percent(100)} height={percent(100)} padding={16}>
      <SegmentedControl
        label="Stockist"
        options={[
          { value: 'kyoto', label: STOCKISTS.kyoto.label },
          { value: 'taipei', label: STOCKISTS.taipei.label }
        ]}
        value={stockist}
        onChange={next => (stockist.value = next as Stockist)}
      />
      <ShelfTag lang={lang} description={description} />
    </column>
  );
}
