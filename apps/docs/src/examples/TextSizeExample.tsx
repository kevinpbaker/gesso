import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

/** The browser text sizes the reader can try, in CSS pixels, and the scale each gives. */
export const TEXT_SIZES = { '16': 1, '20': 1.25, '24': 1.5 } as const;

type TextSize = keyof typeof TEXT_SIZES;

// #region card
/**
 * The studio's kiln on the dashboard. Its temperature sits inside a
 * dial of a fixed size, so the dial holds its text at the written size
 * while the rest of the card follows the reader's setting.
 */
function KilnCard(): UiChild {
  return (
    <row
      gap={14}
      y="center"
      width={percent(100)}
      maxWidth={420}
      padding={16}
      borderRadius={10}
      borderWidth={1}
      borderColor="borderSubtle"
      backgroundColor="surface">
      <column
        textScale={1}
        width={72}
        height={72}
        flexShrink={0}
        x="center"
        y="center"
        borderRadius={36}
        borderWidth={6}
        borderColor="primary">
        <text text="1,240°" textStyle="label" />
      </column>
      <column flexGrow={1} flexShrink={1} minWidth={0} gap={2}>
        <text text="Glaze firing" textStyle="title" />
        <text text="Kiln 2 · tenmoku and celadon" textStyle="body" color="textMuted" />
        <text text="Ready to open Thursday at 9:00" textStyle="bodySmall" color="textMuted" />
      </column>
    </row>
  );
}
// #endregion card

/** The card under a scale the reader picks, standing in for the browser's own setting. */
export function KilnStatus(): UiChild {
  const size = internalState<TextSize>('16');
  const scale = computed(() => TEXT_SIZES[size.value]);

  return (
    <column gap={14} x="center" width={percent(100)} height={percent(100)} padding={16}>
      <SegmentedControl
        label="Browser text size"
        options={[
          { value: '16', label: '16 px' },
          { value: '20', label: '20 px' },
          { value: '24', label: '24 px' }
        ]}
        value={size}
        onChange={next => (size.value = next as TextSize)}
      />
      <column textScale={scale} width={percent(100)} x="center">
        <KilnCard />
      </column>
    </column>
  );
}
