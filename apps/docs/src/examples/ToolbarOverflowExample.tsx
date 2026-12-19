import { percent, type UiChild } from 'gesso-core';
import { Icon, Toolbar, type ToolbarItem } from 'gesso-components';
import { computed, createComponent, internalState } from 'gesso-framework';

/**
 * A drawing program's tools on a `Toolbar` given `items`, floating over
 * the drawing. The palette is held to 220 px, so the tools that do not
 * fit fold into ⋯; each button shows its shortcut in the corner and in
 * its tooltip, and the arrows walk them from one tab stop.
 */

const PATHS: Record<string, string> = {
  choose: 'M5 3l13 8-6 1.5L9 19z',
  line: 'M4 20L20 4',
  rect: 'M4 6h16v12H4z',
  circle: 'M12 4a8 8 0 1 0 0.01 0',
  arrow: 'M4 12h14M13 7l5 5-5 5',
  dimension: 'M4 8v8M20 8v8M4 12h16',
  text: 'M5 5h14M12 5v14'
};

// #region items
const TOOLS: readonly Omit<ToolbarItem, 'pressed'>[] = [
  { value: 'choose', label: 'Choose and move', shortcut: 'V' },
  { value: 'line', label: 'Line', shortcut: 'L', separator: true },
  { value: 'rect', label: 'Rectangle', shortcut: 'R' },
  { value: 'circle', label: 'Circle', shortcut: 'O' },
  { value: 'arrow', label: 'Arrow', shortcut: 'A', separator: true },
  { value: 'dimension', label: 'Dimension', shortcut: 'D' },
  { value: 'text', label: 'Text', shortcut: 'T' }
];

function icon(value: string): () => UiChild {
  return () => createComponent(Icon, { path: PATHS[value], size: 18, style: 'stroke', strokeWidth: 1.6 });
}

/** How wide the floating palette may grow before its tools fold. */
export const PALETTE_WIDTH = 220;

export function DrawingTools(): UiChild {
  const tool = internalState('choose');
  // `pressed` follows the chosen tool; the toolbar rebuilds nothing for
  // it, so focus stays on the button that was pressed.
  const items = computed(() =>
    TOOLS.map(item => ({ ...item, icon: icon(item.value), pressed: item.value === tool.value }))
  );
  return (
    <box padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Toolbar
        label="Drawing tools"
        items={items}
        maxWidth={PALETTE_WIDTH}
        shortcutBadges
        onSelect={value => (tool.value = value)}
      />
    </box>
  );
}
// #endregion items
