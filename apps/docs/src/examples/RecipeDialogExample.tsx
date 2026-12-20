import { autoFocus, percent, type UiChild } from 'gesso-core';
import { Button, Dialog, Toast } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/** The mugs on the shop's product list. */
export const MUGS: readonly Product[] = juniper.products.filter(product => product.category === 'Mugs').slice(0, 4);

/** A deleted product, and where it was in the list. */
interface Deleted {
  readonly product: Product;
  readonly index: number;
}

// #region flow
/** Asking, deleting, undoing and letting go: four cells and five handlers. */
function deleteFlow() {
  const products = internalState<readonly Product[]>(MUGS);
  /** The product the dialog asks about. Kept after it closes, so its title does not change on the way out. */
  const asking = internalState<Product | null>(null);
  const dialogOpen = internalState(false);
  /** The last deletion, and whether it can still be undone. */
  const deleted = internalState<Deleted | null>(null);
  const undoOpen = internalState(false);
  /** Set by Delete in the dialog, and carried out once the dialog has closed. */
  let confirmed = false;

  const ask = (product: Product): void => {
    asking.value = product;
    dialogOpen.value = true;
  };
  const confirm = (): void => {
    confirmed = true;
    dialogOpen.value = false;
  };
  const cancel = (): void => {
    dialogOpen.value = false;
  };
  /** The dialog's `onClose`. Every close ends here, after the dialog has given focus back. */
  const closed = (): void => {
    const product = asking.value;
    if (confirmed && product !== null) {
      deleted.value = { product, index: products.value.indexOf(product) };
      products.value = products.value.filter(each => each !== product);
      undoOpen.value = true;
    }
    confirmed = false;
  };
  const undo = (): void => {
    const held = deleted.value;
    if (undoOpen.value && held !== null) {
      const restored = [...products.value];
      restored.splice(held.index, 0, held.product);
      products.value = restored;
      undoOpen.value = false;
    }
  };
  /** The toast's `onClose`: once the notice has gone, the deletion stays. */
  const letGo = (): void => {
    undoOpen.value = false;
  };

  return { products, asking, dialogOpen, deleted, undoOpen, ask, confirm, cancel, closed, undo, letGo };
}
// #endregion flow

// #region screen
/** The shop's mugs, each with a Delete that asks first and can be undone for a few seconds. */
export function MugList(): UiChild {
  const flow = deleteFlow();
  const undoable = computed(() => (flow.undoOpen.value && flow.deleted.value !== null ? [flow.deleted.value] : []));

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <text text="Mugs" textStyle="title" />
      <column gap={8} role="list" label="Mugs">
        <Each of={flow.products} by="id">
          {product => (
            <row
              gap={12}
              y="center"
              paddingX={12}
              paddingY={6}
              borderRadius={8}
              backgroundColor="surface"
              role="listitem">
              <text text={product.name} textStyle="body" flexGrow={1} />
              <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color="textMuted" />
              <Button
                label={`Delete ${product.name}`}
                variant="plain"
                tone="danger"
                size="small"
                onClick={() => flow.ask(product)}>
                <text text="Delete" textStyle="label" color="danger" />
              </Button>
            </row>
          )}
        </Each>
      </column>

      <Each of={undoable} by={held => held.product.id}>
        {held => (
          <Button
            label={`Undo deleting ${held.product.name}`}
            variant="outlined"
            size="small"
            selfX="start"
            rootModifiers={[autoFocus()]}
            onClick={flow.undo}
          />
        )}
      </Each>

      <Dialog
        open={flow.dialogOpen}
        title={computed(() => `Delete ${flow.asking.value?.name}?`)}
        description="It comes off the shop at once. You have a few seconds to undo."
        onClose={flow.closed}
        footer={
          <row gap={8} x="end" width={percent(100)}>
            <Button label="Keep it" variant="plain" onClick={flow.cancel} />
            <Button label="Delete" variant="filled" tone="danger" onClick={flow.confirm} />
          </row>
        }
      />

      <Toast
        open={flow.undoOpen}
        message={computed(() => `Deleted ${flow.deleted.value?.product.name}`)}
        duration={5000}
        dismissible={false}
        onClose={flow.letGo}
      />
    </column>
  );
}
// #endregion screen
