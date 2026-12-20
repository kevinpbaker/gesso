import { percent, type UiChild } from 'gesso-core';
import { Button, Card, Select, Slider, Switch, TextInput, type SelectOption } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findTeamMember } from './sample';

/** Sam, who answers the support inbox, is the person whose settings these are. */
const SAM = findTeamMember('tm-04')!;

// #region shape
/** Everything Sam can change about the support inbox, in one record. */
interface Settings {
  readonly displayName: string;
  readonly emailDigest: boolean;
  readonly digestFrequency: string;
  readonly closeAfterDays: number;
  readonly showOrder: boolean;
}

/** What the screen starts as, and what Reset writes back. */
const DEFAULTS: Settings = {
  displayName: SAM.name.split(' ')[0],
  emailDigest: true,
  digestFrequency: 'daily',
  closeAfterDays: 7,
  showOrder: true
};

const FREQUENCIES: readonly SelectOption[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' }
];
// #endregion shape

// #region store
/** The settings as one cell, read one field at a time and written through one function. */
function settingsStore() {
  const settings = internalState<Settings>(DEFAULTS);
  const keys = Object.keys(DEFAULTS) as (keyof Settings)[];

  return {
    /** One field. It emits only when that field changes, not when another one does. */
    field: <K extends keyof Settings>(key: K) => computed(() => settings.value[key]),
    update: <K extends keyof Settings>(key: K, value: Settings[K]): void => {
      settings.value = { ...settings.value, [key]: value };
    },
    /** How many fields differ from the defaults. */
    changed: computed(() => keys.filter(key => settings.value[key] !== DEFAULTS[key]).length),
    reset: (): void => {
      settings.value = DEFAULTS;
    }
  };
}
// #endregion store

// #region screen
/** A control with a sentence of help under it. */
function Setting(control: UiChild, help: string): UiChild {
  return (
    <column gap={4}>
      {control}
      <text text={help} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}

const asDays = (days: number) => (days === 1 ? '1 day' : `${days} days`);

/** Sam's settings for the support inbox: three groups, one record, and one rule between two controls. */
export function SupportSettings(): UiChild {
  const { field, update, changed, reset } = settingsStore();
  const digestOn = field('emailDigest');

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <Card title="Profile">
        <TextInput
          label="Display name"
          description="Customers see it on your replies."
          value={field('displayName')}
          onChange={next => update('displayName', next)}
        />
      </Card>

      <Card title="Notifications">
        <column gap={12}>
          {Setting(
            <Switch label="Email digest" checked={digestOn} onChange={next => update('emailDigest', next)} />,
            'One email for all new conversations.'
          )}
          <Select
            label="Digest frequency"
            options={FREQUENCIES}
            value={field('digestFrequency')}
            disabled={computed(() => !digestOn.value)}
            onChange={next => update('digestFrequency', next)}
          />
        </column>
      </Card>

      <Card title="Inbox">
        <column gap={12}>
          {Setting(
            <Slider
              label="Close resolved after"
              min={1}
              max={14}
              format={asDays}
              value={field('closeAfterDays')}
              onChange={next => update('closeAfterDays', next)}
            />,
            'A customer reply opens it again.'
          )}
          <Switch
            label="Show the order beside a reply"
            checked={field('showOrder')}
            onChange={next => update('showOrder', next)}
          />
        </column>
      </Card>

      <row gap={12} y="center">
        <Button
          label="Reset to defaults"
          variant="outlined"
          disabled={computed(() => changed.value === 0)}
          onClick={reset}
        />
        <text
          text={computed(() =>
            changed.value === 0 ? 'Every setting is at its default' : `${changed.value} changed from the defaults`
          )}
          textStyle="bodySmall"
          color="textMuted"
        />
      </row>
    </column>
  );
}
// #endregion screen
