import { percent, type UiChild } from 'gesso-core';
import { Button, FindBar } from 'gesso-components';
import { FindService, type ComponentContext, type Inputs } from 'gesso-framework';

/** The shop's care guide, as its help centre shows it. */
export const CARE = {
  section: 'Help centre · Glazes and care',
  heading: 'Caring for your pottery',
  paragraphs: [
    'Every mug and bowl is glazed inside and out, so it is safe for food. Wash a glazed piece in the dishwasher or by hand.',
    'Let a hot bowl cool before it meets cold water. A sudden change of temperature can craze the glaze.',
    'Planters are glazed on the outside only. Stand one on a saucer, and empty the saucer after you water.'
  ]
} as const;

// #region page
/**
 * A help page with the find bar over it. The bar searches every
 * selectable string on the page; the section line opts out of both.
 */
export function CareGuide(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const find = ctx.inject(FindService);

  return (
    <box position="relative" width={percent(100)} height={percent(100)} backgroundColor="background">
      <column gap={10} padding={16}>
        <text text={CARE.section} textStyle="label" color="textMuted" selectable={false} />
        <text text={CARE.heading} textStyle="title" />
        <text text={CARE.paragraphs[0]} />
        <text text={CARE.paragraphs[1]} />
        <text text={CARE.paragraphs[2]} />
        <row>
          <Button label="Find on this page" variant="outlined" size="small" onClick={() => find.openFind()} />
        </row>
      </column>
      <FindBar inset={10} />
    </box>
  );
}
// #endregion page
