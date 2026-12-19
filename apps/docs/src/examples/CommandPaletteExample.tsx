import { percent, shortcut, shortcuts, UiShortcutRegistry, type UiChild } from 'gesso-core';
import { Button, CommandPalette, type CommandPaletteItem } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

type Screen = 'Orders' | 'Inbox' | 'Classes' | 'Products';

/** What each screen of the shop admin says about itself. */
const SUMMARY: Record<Screen, string> = {
  Orders: `${juniper.orders.length} orders, ${juniper.orders.filter(order => order.status === 'Paid').length} to pack`,
  Inbox: `${juniper.conversations.filter(conversation => conversation.status === 'Open').length} open conversations`,
  Classes: `${juniper.classes.length} classes this week`,
  Products: `${juniper.stockLevels.filter(level => level.state !== 'In stock').length} products low on stock`
};

// #region command-palette
/**
 * The shop admin's palette. Its items go to a screen; Print is listed
 * but cannot run now; "Go to inbox" is not an item at all but a
 * shortcut in the registry, which the palette lists with its keys.
 */
export function ShopCommands(): UiChild {
  const registry = new UiShortcutRegistry();
  const open = internalState(false);
  const screen = internalState<Screen>('Orders');
  const go = (to: Screen) => () => (screen.value = to);

  // A component runs once, so this array is made once.
  const items: readonly CommandPaletteItem[] = [
    { value: 'orders', label: 'Go to orders', group: 'Go to', run: go('Orders') },
    {
      value: 'classes',
      label: 'Go to classes',
      group: 'Go to',
      keywords: ['timetable', 'wheel', 'glazing'],
      run: go('Classes')
    },
    { value: 'products', label: 'Go to products', group: 'Go to', keywords: ['stock', 'shelf'], run: go('Products') },
    { value: 'print', label: 'Print packing slips', group: 'Orders', detail: 'No printer set up', disabled: true }
  ];

  return (
    <column
      modifiers={[
        shortcuts({ registry }),
        shortcut({ registry, keys: 'Mod+I', label: 'Go to inbox', scoped: false, run: go('Inbox') })
      ]}
      gap={10}
      padding={20}
      width={percent(100)}
      height={percent(100)}
      backgroundColor="background">
      <row gap={8} y="center">
        <text text={screen} textStyle="title" flexGrow={1} />
        <Button label="Commands" variant="outlined" size="small" onClick={() => (open.value = true)} />
      </row>
      <text text={computed(() => SUMMARY[screen.value])} color="textMuted" />
      <CommandPalette
        items={items}
        registry={registry}
        shortcut="Mod+Shift+P"
        open={open}
        onOpenChange={next => (open.value = next)}
        width={440}
        listHeight={240}
      />
    </column>
  );
}
// #endregion command-palette
