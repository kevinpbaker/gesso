import type { UiChild } from 'gesso-core';
import { InspectorRow, InspectorSection, SegmentedControl, UnitField, sharedValue } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

/** A shipping box the studio packs orders in, in centimetres and kilograms. */
interface Box {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly weight: number;
}

type Measure = keyof Box;

const CHOICES = [
  { value: '0', label: 'Small box' },
  { value: '1', label: 'Large box' },
  { value: 'both', label: 'Both' }
];

const CENTIMETRES = { mm: 0.1, in: 2.54 };

// #region inspector
/**
 * The shop's two shipping boxes. Choose one or both: with both, a
 * field whose values differ says Mixed, and an arrow or a scrub on it
 * moves each box from its own value.
 */
export function ShippingBoxes(): UiChild {
  const boxes = internalState<readonly Box[]>([
    { width: 30, depth: 20, height: 15, weight: 0.3 },
    { width: 30, depth: 30, height: 25, weight: 0.6 }
  ]);
  const chosen = internalState<readonly number[]>([0]);

  const write = (measure: Measure, next: (old: number) => number) => {
    boxes.value = boxes.value.map((box, index) =>
      chosen.value.includes(index) ? { ...box, [measure]: Math.max(0, next(box[measure])) } : box
    );
  };

  /** A field for one measure: a typed value sets each chosen box, a nudge moves each from its own. */
  const field = (measure: Measure, label: string, short: string, unit: string, step: number) => {
    const shared = computed(() => sharedValue(chosen.value.map(index => boxes.value[index][measure])));
    return (
      <UnitField
        label={label}
        short={short}
        unit={unit}
        units={unit === 'cm' ? CENTIMETRES : undefined}
        min={0}
        step={step}
        value={computed(() => shared.value.value ?? 0)}
        mixed={computed(() => shared.value.mixed)}
        flexGrow={1}
        flexBasis={0}
        onCommit={(value: number) => write(measure, () => value)}
        onNudge={(delta: number) => write(measure, old => old + delta)}
      />
    );
  };

  return (
    <column gap={16} padding={16} width={320} backgroundColor="background">
      <SegmentedControl
        label="Editing"
        options={CHOICES}
        defaultValue="0"
        onChange={(value: string) => (chosen.value = value === 'both' ? [0, 1] : [Number(value)])}
      />
      <InspectorSection title="Size">
        <column gap={6}>
          <InspectorRow label="Base">
            <row gap={8} flexGrow={1}>
              {field('width', 'Width', 'W', 'cm', 1)}
              {field('depth', 'Depth', 'D', 'cm', 1)}
            </row>
          </InspectorRow>
          <InspectorRow label="Height">{field('height', 'Height', 'H', 'cm', 1)}</InspectorRow>
        </column>
      </InspectorSection>
      <InspectorSection title="Packing">
        <InspectorRow label="Empty">{field('weight', 'Empty weight', 'kg', 'kg', 0.1)}</InspectorRow>
      </InspectorSection>
    </column>
  );
}
// #endregion inspector
