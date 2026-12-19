import { percent, type UiChild } from 'gesso-core';
import { Accordion, Button, type AccordionSection } from 'gesso-components';
import { internalState } from 'gesso-framework';

function answer(text: string): UiChild {
  return <text text={text} textStyle="body" color="textMuted" />;
}

// #region sections
/** Declared once, at module scope: a fresh array is a fresh set of sections. */
const CLASS_DETAILS: readonly AccordionSection[] = [
  {
    value: 'bring',
    label: 'What to bring',
    content: answer('Clothes that can get muddy and short nails. Aprons and tools are at the studio.')
  },
  {
    value: 'firing',
    label: 'Firing and pickup',
    content: answer('Pieces are fired and glazed over two weeks. We email you when they are ready.')
  },
  {
    value: 'cancel',
    label: 'Cancelling a seat',
    content: answer('Cancel up to 48 hours before for a full refund. The seat goes to the waitlist.')
  }
];

const SHIPPING: readonly AccordionSection[] = [
  {
    value: 'delivery',
    label: 'When will my order arrive?',
    content: answer('Orders ship in two working days and arrive in three to five more.')
  },
  {
    value: 'returns',
    label: 'Can I return a piece?',
    content: answer('Within 30 days, unused and in the box it came in.')
  }
];
// #endregion sections

// #region accordion
/**
 * The class page's details, controlled so that two buttons can open and
 * close them all, and the shop's shipping questions, uncontrolled and
 * exclusive, so one answer shows at a time.
 */
export function ClassDetails(): UiChild {
  const open = internalState<readonly string[]>(['bring']);
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <text text="Wheel throwing for beginners" textStyle="title" />
      <row gap={8}>
        <Button
          label="Expand all"
          variant="outlined"
          size="small"
          onClick={() => (open.value = CLASS_DETAILS.map(section => section.value))}
        />
        <Button label="Collapse all" variant="outlined" size="small" onClick={() => (open.value = [])} />
      </row>
      <Accordion sections={CLASS_DETAILS} open={open} onOpenChange={next => (open.value = next)} />
      <text text="Shipping and returns" textStyle="title" />
      <Accordion sections={SHIPPING} defaultOpen={['delivery']} exclusive />
    </column>
  );
}
// #endregion accordion
