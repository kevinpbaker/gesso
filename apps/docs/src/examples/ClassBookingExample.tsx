import { percent, type UiChild } from 'gesso-core';
import { Alert, Button, email, field, form, NumberInput, range, required, Select, TextInput } from 'gesso-components';
import { internalState, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { formatTime, formatWeekday, juniper, type StudioClass } from './sample';

/** The classes that still have a seat, as the booking form offers them. */
export const OPEN_CLASSES: readonly StudioClass[] = juniper.classes.filter(lesson => lesson.booked < lesson.seats);

const CLASS_OPTIONS = OPEN_CLASSES.map(lesson => ({
  value: lesson.id,
  label: `${lesson.title}, ${formatWeekday(lesson.startsAt)} ${formatTime(lesson.startsAt)}`
}));

/** Seats still free in a class. */
export function seatsLeft(classId: string): number {
  const lesson = OPEN_CLASSES.find(candidate => candidate.id === classId);
  return lesson === undefined ? 0 : lesson.seats - lesson.booked;
}

// #region form
/**
 * Booking a seat in a Juniper class: four fields, the rules on each,
 * one rule that reads two fields, and a button that will not book
 * until all of them pass.
 */
export function ClassBooking(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const booked = internalState('');
  const booking = form(
    ctx,
    {
      name: field({ initial: '', validate: [required('Enter your name')] }),
      email: field({ initial: '', validate: [required('Enter an email for the confirmation'), email()] }),
      classId: field({ initial: OPEN_CLASSES[0].id }),
      seats: field({ initial: 1, validate: [range(1, 4, 'Book from 1 to 4 seats')] })
    },
    {
      // A rule that reads two fields belongs to the form, not to either field.
      validate: values => {
        const left = seatsLeft(values.classId);
        return values.seats > left ? { fields: { seats: `Only ${left} left in this class` } } : null;
      },
      onSubmit: values => {
        const lesson = CLASS_OPTIONS.find(option => option.value === values.classId);
        booked.value = `${values.seats} × ${lesson?.label}. The confirmation goes to ${values.email}.`;
      }
    }
  );

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <TextInput label="Name" {...booking.fields.name.bind()} />
      <TextInput label="Email" placeholder="you@example.com" {...booking.fields.email.bind()} />
      <Select label="Class" options={CLASS_OPTIONS} {...booking.fields.classId.bind()} />
      <NumberInput label="Seats" min={1} max={4} {...booking.fields.seats.bind()} />
      <row>
        <Button label="Book" variant="filled" tone="accent" onClick={() => void booking.submit()} />
      </row>
      <Show when={booked}>{() => <Alert title="Booked" message={booked} tone="accent" />}</Show>
    </column>
  );
}
// #endregion form
