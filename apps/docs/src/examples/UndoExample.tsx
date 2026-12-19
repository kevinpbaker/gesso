import { percent, shortcuts, UiShortcutRegistry, type UiChild } from 'gesso-core';
import { Button, NumberInput } from 'gesso-components';
import {
  computed,
  Each,
  FocusService,
  internalState,
  registerUndoShortcuts,
  UndoStack,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import { juniper, type Product } from './sample';

/** Three things on Juniper's shelf whose counts the studio lead corrects after a stocktake. */
export const SHELF: readonly Product[] = ['Speckled mug', 'Fog bowl', 'Moss planter'].map(name =>
  juniper.products.find(product => product.name === name)!
);

// #region stock
/**
 * A stocktake. Every change is pushed onto the app's `UndoStack` as the
 * two functions that make and unmake it, written as positions rather
 * than steps, so a coalesced run still undoes to the right place.
 */
export function Stocktake(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const undo = ctx.inject(UndoStack);
  const shelf = internalState(SHELF);
  const counts = internalState<Readonly<Record<string, number>>>(
    Object.fromEntries(SHELF.map(product => [product.id, product.stock]))
  );

  const setCount = (id: string, count: number) => (counts.value = { ...counts.value, [id]: count });
  const putBack = (product: Product, at: number) => {
    const rest = shelf.value.filter(entry => entry.id !== product.id);
    shelf.value = [...rest.slice(0, at), product, ...rest.slice(at)];
  };
  const takeOff = (id: string) => (shelf.value = shelf.value.filter(entry => entry.id !== id));

  const count = (product: Product, to: number) => {
    const from = counts.value[product.id];
    setCount(product.id, to);
    // One entry per product while the edits keep coming: the first
    // edit's undo, the newest edit's redo.
    undo.push({
      label: `${product.name} count`,
      coalesce: `count:${product.id}`,
      undo: () => setCount(product.id, from),
      redo: () => setCount(product.id, to)
    });
  };
  const remove = (product: Product) => {
    const at = shelf.value.indexOf(product);
    takeOff(product.id);
    undo.push({ label: `Remove ${product.name}`, undo: () => putBack(product, at), redo: () => takeOff(product.id) });
  };
  // #endregion stock

  // #region keys
  const registry = new UiShortcutRegistry();
  const focus = ctx.inject(FocusService);
  // Mod+Z steps aside while focus is in a field, so the field undoes its own typing.
  ctx.onUnmount(registerUndoShortcuts({ registry, stack: undo, focused: () => focus.focused.value, group: 'Edit' }));
  // #endregion keys

  return (
    <column
      modifiers={[shortcuts({ registry })]}
      gap={10}
      padding={16}
      width={percent(100)}
      height={percent(100)}
      backgroundColor="background">
      <row gap={8}>
        <Button
          label={computed(() => (undo.undoLabel.value === null ? 'Undo' : `Undo ${undo.undoLabel.value}`))}
          variant="outlined"
          size="small"
          disabled={computed(() => !undo.canUndo.value)}
          onClick={() => undo.undo()}
        />
        <Button
          label={computed(() => (undo.redoLabel.value === null ? 'Redo' : `Redo ${undo.redoLabel.value}`))}
          variant="outlined"
          size="small"
          disabled={computed(() => !undo.canRedo.value)}
          onClick={() => undo.redo()}
        />
      </row>
      <Each of={shelf} by="id">
        {product => (
          <row gap={10} y="center" padding={8} borderRadius={8} backgroundColor="surface">
            <text text={product.name} flexGrow={1} />
            <NumberInput
              label={`${product.name} on hand`}
              labelHidden
              min={0}
              width={150}
              value={computed(() => counts.value[product.id])}
              onChange={to => count(product, to)}
            />
            <Button
              label="Remove"
              description={`Take ${product.name} off the shelf`}
              variant="plain"
              tone="danger"
              size="small"
              onClick={() => remove(product)}
            />
          </row>
        )}
      </Each>
    </column>
  );
}
