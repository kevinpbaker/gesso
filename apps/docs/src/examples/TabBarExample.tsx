import { percent, type UiChild } from 'gesso-core';
import { TabBar, type TabBarTab } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

/** The first line of each of the studio's notes, as the editor under the bar shows it. */
const FIRST_LINES: Record<string, string> = {
  shipping: 'Orders ship within two working days of payment.',
  glazes: 'Celadon: two dips, fired to cone 10.',
  classes: 'Wheel throwing for beginners runs on Monday at 6 PM.',
  returns: 'Unused pieces can come back within 30 days.'
};

// #region tab-bar
/**
 * The studio's notes, open in an editor. Every callback writes the
 * change into `files`: the bar reports what the person did, and nothing
 * moves until the owner writes it.
 */
export function StudioNotes(): UiChild {
  const files = internalState<readonly TabBarTab[]>([
    { value: 'shipping', label: 'shipping.md', detail: 'policies' },
    { value: 'glazes', label: 'glazes.md', detail: 'studio', dirty: true },
    { value: 'classes', label: 'classes.md', detail: 'studio' },
    { value: 'returns', label: 'returns.md', detail: 'policies', preview: true }
  ]);
  const open = internalState('shipping');
  let made = 0;

  const close = (value: string) => {
    const at = files.value.findIndex(file => file.value === value);
    const rest = files.value.filter(file => file.value !== value);
    files.value = rest;
    // The neighbour takes over, as an editor's tabs do.
    if (open.value === value) open.value = rest[Math.min(at, rest.length - 1)]?.value ?? '';
  };
  const move = (value: string, index: number) => {
    const file = files.value.find(each => each.value === value)!;
    const rest = files.value.filter(each => each.value !== value);
    files.value = [...rest.slice(0, index), file, ...rest.slice(index)];
  };
  const rename = (value: string, label: string) => {
    files.value = files.value.map(file => (file.value === value ? { ...file, label } : file));
  };
  const add = () => {
    made += 1;
    files.value = [...files.value, { value: `new-${made}`, label: `Untitled-${made}` }];
    open.value = `new-${made}`;
  };

  const title = computed(() => files.value.find(file => file.value === open.value)?.label ?? '');

  return (
    <column gap={0} padding={12} width={percent(100)} height={percent(100)}>
      <TabBar
        label="Open notes"
        tabs={files}
        value={open}
        onChange={value => (open.value = value)}
        onClose={close}
        onMove={move}
        onRename={rename}
        onAdd={add}
        addLabel="New note"
      />
      <column gap={6} padding={12} flexGrow={1} backgroundColor="surface">
        <text text={title} textStyle="title" />
        <text text={computed(() => FIRST_LINES[open.value] ?? '')} textStyle="body" color="textMuted" textWrap="word" />
      </column>
    </column>
  );
}
// #endregion tab-bar
