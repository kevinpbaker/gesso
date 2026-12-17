import { describe, expect, it } from 'vitest';
import { Constraints } from './LayoutTypes';
import { LayoutRecord } from './LayoutRecord';
import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';

/**
 * `reset()` is a hand-written list of every field's initial value, and
 * a field added above it and forgotten below it would carry one full
 * layout's answer into the next. Nothing else would notice: a test that
 * lays out once never reuses a record, and the fault shows up as one
 * stale box on a screen. These two compare the record generically, so
 * the omission fails here instead.
 */
/**
 * Kept across a reset on purpose: each is checked before it is used.
 * The text memos check their own requests (`LayoutRecord.textBounded`);
 * the resolved layout properties are vouched for by `propsVersion`
 * (`LayoutEngine.resolveLayoutProps`). The scroll offset and its bars'
 * time are where the person left the container, applied again and
 * clamped every pass (`LayoutEngine.applyScrollOffset`).
 */
const CARRIED = new Set([
  'scrollX',
  'scrollY',
  'scrollbarVisibleUntil',
  'textBounded',
  'textUnbounded',
  'propsVersion',
  'propsFromNodeAlone',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'marginLeft',
  'marginRight',
  'marginTop',
  'marginBottom',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
  'flexGrow',
  'flexShrink',
  'flexBasisZero',
  'minWidthAuto',
  'minHeightAuto',
  'marginLeftAuto',
  'marginRightAuto',
  'marginTopAuto',
  'marginBottomAuto',
  'aspectRatio',
  'positioned',
  'absolute',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'lifted',
  'liftBoundary',
  'clips',
  'scrollable',
  'scrollsText',
  'hidesScrollbars',
  'textScrollbars',
  'mirrored',
  'sticky',
  'percentWidth',
  'percentHeight',
  'propsBaseWidth',
  'propsBaseHeight'
]);

describe('LayoutRecord.reset', () => {
  const graph = new UiGraph();
  const node = graph.createNode('n', UiNodeType.Box);

  it('leaves a used record indistinguishable from a new one', () => {
    const used = new LayoutRecord(node);
    // Every own field written to something other than its default,
    // whatever its type, so nothing is reset by luck.
    for (const key of Object.keys(used) as (keyof LayoutRecord)[]) {
      if (key === 'node') {
        continue;
      }
      const value = (used as unknown as Record<string, unknown>)[key];
      (used as unknown as Record<string, unknown>)[key] =
        typeof value === 'number' ? value + 7 : typeof value === 'boolean' ? !value : { touched: true };
    }
    used.lastConstraints = Constraints.tight(3, 4);
    const written: Record<string, unknown> = { ...used };
    used.reset();

    const fresh = new LayoutRecord(node);
    for (const key of Object.keys(fresh)) {
      if (CARRIED.has(key)) {
        expect((used as unknown as Record<string, unknown>)[key], `LayoutRecord.reset() drops '${key}'`).toBe(
          written[key]
        );
        continue;
      }
      expect(
        (used as unknown as Record<string, unknown>)[key],
        `LayoutRecord.reset() does not restore '${key}'`
      ).toEqual((fresh as unknown as Record<string, unknown>)[key]);
    }
    expect(used.node).toBe(node);
  });

  it('keeps the alternate measurement out of the current one', () => {
    const rec = new LayoutRecord(node);
    rec.measuredWidth = 10;
    rec.measuredHeight = 20;
    rec.hasBaseline = true;
    rec.baseline = 4;
    rec.lastConstraints = Constraints.tight(10, 20);
    rec.saveAlt();
    rec.measuredWidth = 30;
    rec.measuredHeight = 40;
    rec.hasBaseline = false;
    rec.baseline = 0;
    rec.lastConstraints = Constraints.tight(30, 40);

    expect(rec.recallAlt(Constraints.tight(10, 20))).toBe(true);
    expect([rec.measuredWidth, rec.measuredHeight, rec.hasBaseline, rec.baseline]).toEqual([10, 20, true, 4]);
    expect(rec.lastConstraints.maxWidth).toBe(10);

    expect(rec.recallAlt(Constraints.tight(30, 40))).toBe(true);
    expect([rec.measuredWidth, rec.measuredHeight, rec.hasBaseline, rec.baseline]).toEqual([30, 40, false, 0]);
    expect(rec.lastConstraints.maxWidth).toBe(30);
  });

  it('drops the measurement that was used longest ago for a fourth question', () => {
    const rec = new LayoutRecord(node);
    const ask = (width: number) => {
      rec.measuredWidth = width;
      rec.lastConstraints = Constraints.tight(width, 1);
    };
    ask(1);
    rec.saveAlt();
    ask(2);
    rec.saveAlt();
    ask(3);
    // The first is used again, which leaves the second the oldest.
    expect(rec.recallAlt(Constraints.tight(1, 1))).toBe(true);
    rec.saveAlt();
    ask(4);
    expect(rec.recallAlt(Constraints.tight(2, 1))).toBe(false);
    expect(rec.recallAlt(Constraints.tight(3, 1))).toBe(true);
    expect(rec.recallAlt(Constraints.tight(1, 1))).toBe(true);
    expect(rec.recallAlt(Constraints.tight(4, 1))).toBe(true);
  });

  it('remembers three measurements, so a third question does not evict the other two', () => {
    const rec = new LayoutRecord(node);
    const ask = (width: number) => {
      rec.measuredWidth = width;
      rec.lastConstraints = Constraints.tight(width, 1);
    };
    ask(1);
    rec.saveAlt();
    ask(2);
    rec.saveAlt();
    ask(3);
    // Each of the earlier two comes back, in any order, as often as asked.
    for (const width of [1, 2, 3, 2, 1, 3]) {
      if (rec.lastConstraints.maxWidth !== width) {
        expect(rec.recallAlt(Constraints.tight(width, 1))).toBe(true);
      }
      expect(rec.measuredWidth).toBe(width);
    }
    expect(rec.recallAlt(Constraints.tight(4, 1))).toBe(false);
    rec.forgetAlts();
    expect(rec.recallAlt(Constraints.tight(2, 1))).toBe(false);
  });
});
