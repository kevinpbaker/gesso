import { percent, type UiChild, type UiGroupEdit, type UiNode } from 'gesso-core';
import { Each, EditingService, internalState, type ComponentContext, type Inputs } from 'gesso-framework';

/** One paragraph of a product page, each drawn by a field of its own. */
export interface Paragraph {
  readonly id: string;
  readonly text: string;
}

/** The shop's description of the Fog bowl, one paragraph per field. */
export const FOG_BOWL: readonly Paragraph[] = [
  { id: 'p1', text: 'Thrown on the wheel from speckled stoneware.' },
  { id: 'p2', text: 'The fog glaze breaks pale where it runs thin at the rim.' },
  { id: 'p3', text: 'Safe in the dishwasher and the microwave.' }
];

// #region group
/**
 * A product description as three fields that select as one. An edit
 * over a selection that crosses paragraphs comes to `onEdit`, which
 * joins the paragraphs it touched and puts the caret after the edit.
 */
export function ProductNotes(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const editing = ctx.inject(EditingService);
  const paragraphs = internalState(FOG_BOWL);
  const idOf = new WeakMap<UiNode, string>();
  let nextId = FOG_BOWL.length + 1;

  const onEdit = (edit: UiGroupEdit) => {
    const list = paragraphs.value;
    const first = list.findIndex(paragraph => paragraph.id === idOf.get(edit.start.node));
    const last = list.findIndex(paragraph => paragraph.id === idOf.get(edit.end.node));
    const head = list[first].text.slice(0, edit.start.offset);
    const tail = list[last].text.slice(edit.end.offset);
    const typed = edit.inputType.startsWith('insert') ? (edit.data ?? '') : '';
    const joined =
      edit.inputType === 'insertParagraph'
        ? [
            { id: list[first].id, text: head },
            { id: `p${nextId++}`, text: tail }
          ]
        : [{ id: list[first].id, text: head + typed + tail }];
    paragraphs.value = [...list.slice(0, first), ...joined, ...list.slice(last + 1)];
    const caret = { node: edit.start.node, offset: head.length + typed.length };
    editing.select(caret, caret);
  };

  return (
    <column
      gap={8}
      padding={16}
      width={percent(100)}
      height={percent(100)}
      backgroundColor="background"
      editingGroup={{ onEdit }}>
      <Each of={paragraphs} by={paragraph => paragraph.id}>
        {paragraph => (
          <editabletext
            ref={node => node !== null && idOf.set(node, paragraph.id)}
            label="Description"
            value={paragraph.text}
            multiline
            width={percent(100)}
            textStyle="body"
          />
        )}
      </Each>
    </column>
  );
}
// #endregion group
