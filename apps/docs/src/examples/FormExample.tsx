import { percent } from 'gesso-core';
import { Button, Checkbox, email, field, form, required, Select, TextInput } from 'gesso-components';
import { internalState, Show, type ComponentContext, type Inputs } from 'gesso-framework';

const SHOP_TYPES = [
  { value: 'cafe', label: 'Café' },
  { value: 'homeware', label: 'Homeware shop' },
  { value: 'florist', label: 'Florist' },
  { value: 'restaurant', label: 'Restaurant' }
];

// #region form
/**
 * Juniper's wholesale application: three controls, three rules, and a
 * button that will not send until they pass. `bind()` spreads onto a
 * control the value, the writer, the message to show once the field has
 * been left, and the ref the form uses to put the caret in the first
 * field that failed.
 */
export function Form(_inputs: Inputs<{}>, ctx: ComponentContext) {
  const sent = internalState(false);
  const application = form(
    ctx,
    {
      email: field({ initial: '', validate: [required('We need an address to reply to'), email()] }),
      shopType: field({ initial: 'cafe' }),
      terms: field({ initial: false, validate: [required('Accept the trade terms to apply')] })
    },
    {
      onSubmit: () => {
        sent.value = true;
      }
    }
  );

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} y="center" backgroundColor="background">
      <text text="Sell Juniper in your shop" textStyle="title" color="text" />
      <TextInput label="Work email" placeholder="you@example.com" {...application.fields.email.bind()} />
      <Select label="Kind of shop" options={SHOP_TYPES} {...application.fields.shopType.bind()} />
      <Checkbox label="I have read the trade terms" {...application.fields.terms.bindAs('checked')} />
      <Button label="Apply" selfX="start" onClick={() => void application.submit()} />
      <Show when={sent}>
        {() => <text text="Thanks. We reply within two working days." textStyle="bodySmall" color="textMuted" />}
      </Show>
    </column>
  );
}
// #endregion form
