import { percent, type UiChild } from 'gesso-core';
import { Switch, TextInput } from 'gesso-components';
import {
  computed,
  IndexedDbStorage,
  MemoryStorage,
  persisted,
  type ComponentContext,
  type Inputs,
  type StorageAdapter
} from 'gesso-framework';

import { isStill } from '../still';

/** What the shipping desk prints on every packing slip. */
export interface SlipSettings {
  readonly message: string;
  readonly careCard: boolean;
}

export const SLIP_DEFAULTS: SlipSettings = { message: 'Thank you for buying handmade.', careCard: true };

/** Refuses a record this version does not understand, so it costs one default instead of a broken screen. */
export function isSlipSettings(raw: unknown): raw is SlipSettings {
  const record = raw as Partial<SlipSettings> | null;
  return typeof record?.message === 'string' && typeof record.careCard === 'boolean';
}

/** This site's own database, or memory while a screenshot is taken so every shot starts the same. */
function slipStore(): StorageAdapter {
  return isStill() ? new MemoryStorage() : new IndexedDbStorage({ database: 'gesso-docs' });
}

// #region slip
/**
 * The packing-slip settings. Change them and reload the page: they come
 * back, because `persisted` wrote them to IndexedDB and read them back
 * at start-up. Until the read lands, the screen shows the defaults.
 */
export function PackingSlipSettings(inputs: Inputs<{ storage?: StorageAdapter }>, ctx: ComponentContext): UiChild {
  const slip = persisted(inputs.storage.value ?? slipStore(), 'packing-slip', {
    initial: SLIP_DEFAULTS,
    revive: raw => (isSlipSettings(raw) ? raw : null)
  });
  ctx.onUnmount(() => {
    void slip.save();
    slip.dispose();
  });

  const note = computed(() => {
    if (slip.status.value === 'loading') return 'Restoring your settings';
    if (slip.saveError.value !== null) return slip.saveError.value;
    return slip.saving.value > 0 ? 'Saving' : 'Saved on this device';
  });

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text="Packing slips" textStyle="title" />
      <TextInput
        label="Message on every slip"
        value={computed(() => slip.value.value.message)}
        onChange={message => slip.set({ ...slip.current, message })}
      />
      <Switch
        label="Include a glaze care card"
        checked={computed(() => slip.value.value.careCard)}
        onChange={careCard => slip.set({ ...slip.current, careCard })}
      />
      <text text={note} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion slip
