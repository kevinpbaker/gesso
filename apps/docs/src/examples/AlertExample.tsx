import { percent, type UiChild } from 'gesso-core';
import { Alert, Button } from 'gesso-components';
import { internalState, Show } from 'gesso-framework';

// #region alert
/**
 * The studio's class bookings page. The kiln notice was there when the
 * page loaded, so it stands without being announced. The declined card
 * arrived as news and needs action, so it is `danger` and interrupts.
 * The stock sync is news that can wait, so it is `accent` and polite.
 */
export function ClassBookings(): UiChild {
  const declined = internalState(true);
  const syncing = internalState(false);
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <Alert
        live={false}
        title="Kiln maintenance on Friday"
        message="Friday's glazing class moves to Saturday at the same time."
        width={percent(100)}
      />
      <Show when={declined}>
        {() => (
          <Alert
            tone="danger"
            title="Card declined"
            message="Aiko Hayashi's seat in Wheel throwing for beginners is held until another card is added."
            width={percent(100)}
            onDismiss={() => (declined.value = false)}>
            <row>
              <Button label="Email Aiko" variant="outlined" size="small" />
            </row>
          </Alert>
        )}
      </Show>
      <Show when={syncing}>
        {() => (
          <Alert
            tone="accent"
            title="Syncing class seats"
            message="This takes about a minute. You can keep working."
            width={percent(100)}
          />
        )}
      </Show>
      <row>
        <Button label="Sync seats" variant="outlined" size="small" onClick={() => (syncing.value = true)} />
      </row>
    </column>
  );
}
// #endregion alert
