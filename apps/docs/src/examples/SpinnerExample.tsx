import { percent, type UiChild } from 'gesso-core';
import { Spinner } from 'gesso-components';

// #region spinner
/**
 * Three waits on the studio's admin pages. Each spinner sits beside the
 * sentence it belongs to and is named for the work, so a screen reader
 * hears "Syncing stock" rather than "Loading" three times.
 */
export function StudioWaits(): UiChild {
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={10} y="center">
        <Spinner label="Syncing stock" />
        <text text="Syncing stock with the online shop" textStyle="body" flexShrink={1} />
      </row>
      <row gap={10} y="center">
        <Spinner size={14} label="Sending the receipt" color="textMuted" />
        <text text="Order #4999: sending the receipt" textStyle="bodySmall" color="textMuted" flexShrink={1} />
      </row>
      <column gap={10} x="center" y="center" flexGrow={1}>
        <Spinner size={32} label="Loading this week's classes" />
        <text text="Loading this week's classes" textStyle="bodySmall" color="textMuted" />
      </column>
    </column>
  );
}
// #endregion spinner
