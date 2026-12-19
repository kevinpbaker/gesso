import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

// #region vanished
/**
 * A product name that is not there. The row is 240 wide, and the stock
 * badge beside the name is 240 wide and refuses to shrink, so nothing
 * is left for the name. It is still a node, still measured: it is zero
 * pixels wide, and `explain` says why.
 */
export function Vanished(): UiChild {
  const rigid = internalState(true);
  return (
    <column gap={14} x="center" y="center" width={percent(100)} height={percent(100)} padding={20}>
      <row width={240} height={28} borderWidth={1} borderColor="border" borderRadius={6}>
        <box
          width={240}
          flexShrink={computed(() => (rigid.value ? 0 : 1))}
          paddingLeft={8}
          y="center"
          backgroundColor="controlBackground"
          borderRadius={6}>
          <text text="Back-ordered until Friday" textStyle="bodySmall" color="textMuted" />
        </box>
        <text label="title" text="Speckled mug" textStyle="body" textOverflow="ellipsis" />
      </row>
      <Button
        label={computed(() => (rigid.value ? 'Let the badge shrink' : 'Make the badge rigid'))}
        variant="outlined"
        size="small"
        onClick={() => (rigid.value = !rigid.value)}
      />
    </column>
  );
}
// #endregion vanished
