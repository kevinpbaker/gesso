import { percent, type UiChild } from 'gesso-core';
import { RichTextEditor } from 'gesso-components';
import { internalState } from 'gesso-framework';

// #region markdown
/**
 * The studio's notes on one glaze, as the shop stores them. The heading,
 * bold, list and tasks become blocks and styled runs; the table is a
 * block that holds its exact source. Press Markdown to see the string.
 */
export const GLAZE_NOTES = `## Moss glaze

Our studio green, best on **speckled stoneware**.

| Cone | Result |
| --- | --- |
| 5 | Glossy, pools in the throwing lines |
| 6 | Breaks to brown on the rims |

- [x] Test tiles fired
- [ ] Photograph the Fog bowls`;

export function GlazeNotes(): UiChild {
  const markdown = internalState(GLAZE_NOTES);
  return (
    <column padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <RichTextEditor label="Glaze notes" value={markdown} onChange={next => (markdown.value = next)} flexGrow={1} />
    </column>
  );
}
// #endregion markdown
