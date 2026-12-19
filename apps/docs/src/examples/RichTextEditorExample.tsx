import { percent, type UiChild } from 'gesso-core';
import { Button, RichTextEditor } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

/** The Moss planter's description as the shop stores it: markdown. */
export const SAMPLE = `## Moss planter

Thrown on the wheel in **stoneware** and finished in our *Moss* glaze, so no two are quite alike.

- Drainage hole with a cork plug
- Fits a 12 cm nursery pot
- [ ] Add photos of the glaze

> Wipe clean with a damp cloth. Not for the dishwasher.`;

// #region editor
/**
 * Editing a product's description. The editor reports markdown through
 * `onChange`; the shop keeps the last saved copy, so Save is on only
 * while the two differ. Undo back to the start and Save turns off,
 * because an untouched document is written back byte for byte.
 */
export function ProductDescription(): UiChild {
  const markdown = internalState(SAMPLE);
  const saved = internalState(SAMPLE);
  const unsaved = computed(() => markdown.value !== saved.value);

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <RichTextEditor
        label="Product description"
        placeholder="Describe the piece, or type / for a block"
        value={markdown}
        onChange={next => (markdown.value = next)}
        flexGrow={1}
      />
      <row gap={12} y="center">
        <Button
          label="Save"
          tone="accent"
          disabled={computed(() => !unsaved.value)}
          onClick={() => (saved.value = markdown.value)}
        />
        <text text={computed(() => (unsaved.value ? 'Unsaved changes' : 'Saved'))} color="textMuted" />
      </row>
    </column>
  );
}
// #endregion editor
