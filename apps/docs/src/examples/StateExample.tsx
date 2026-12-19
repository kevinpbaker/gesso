import { BehaviorSubject, type Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { channel, computed, Each, internalState, type ComponentContext, type Inputs } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

// #region contract
/** One line of the basket, already shaped for the screen. */
export interface BasketLine {
  readonly id: string;
  readonly name: string;
  readonly quantity: number;
}

/** What the screen may read. Every key holds plain data. */
export interface BasketView {
  readonly lines: readonly BasketLine[];
  readonly total: string;
}

/** What the screen may ask for. No return values: the effect comes back as a patch. */
export interface BasketCommands {
  add(id: string): void;
  remove(id: string): void;
}

/**
 * The barrier, declared once and imported by both sides: a name, a
 * shape and an initial value, with no implementation. The initial
 * value is what the screen shows before the first patch.
 */
export const Basket = channel<BasketView, BasketCommands>('docs-basket', { lines: [], total: '$0.00' });
// #endregion contract

/** Three things from Juniper's shelf. */
export const CATALOGUE: readonly Product[] = ['Speckled mug', 'Fog bowl', 'Moss planter'].map(name =>
  juniper.products.find(product => product.name === name)!
);

// #region app
/**
 * The application behind the channel: plain classes and plain RxJS,
 * with no framework import and nothing that knows a screen exists.
 * It formats `total` because it is the layer with the numbers in hand.
 */
export class BasketModel {
  private readonly counts = new BehaviorSubject<Readonly<Record<string, number>>>({ [CATALOGUE[0].id]: 1 });

  readonly lines: Observable<readonly BasketLine[]> = this.counts.pipe(
    map(counts => CATALOGUE.map(item => ({ id: item.id, name: item.name, quantity: counts[item.id] ?? 0 })))
  );

  readonly total: Observable<string> = this.counts.pipe(
    map(counts => formatMoney(CATALOGUE.reduce((sum, item) => sum + item.priceCents * (counts[item.id] ?? 0), 0)))
  );

  add(id: string): void {
    const counts = this.counts.value;
    this.counts.next({ ...counts, [id]: (counts[id] ?? 0) + 1 });
  }

  remove(id: string): void {
    const counts = this.counts.value;
    this.counts.next({ ...counts, [id]: Math.max(0, (counts[id] ?? 0) - 1) });
  }
}
// #endregion app

// #region source
/** What the owning side supplies: one Observable per view key, one handler per command. */
export function basketSource() {
  const basket = new BasketModel();
  return {
    view: { lines: basket.lines, total: basket.total },
    commands: {
      add: (id: string) => basket.add(id),
      remove: (id: string) => basket.remove(id)
    }
  };
}
// #endregion source

// #region service
/**
 * Which product the reader is looking at. View state: it never leaves
 * this thread and does not survive a reload, so it is a plain class the
 * runtime constructs once and hands to whoever injects it.
 */
export class Selection {
  readonly productId = internalState<string | null>(null);
}
// #endregion service

// #region send
/**
 * One line, holding both kinds of state. Its name writes the service,
 * because the selection stays here. The steppers send a command,
 * because the quantity belongs to whoever owns the basket.
 */
function Line(inputs: Inputs<{ line: BasketLine }>, ctx: ComponentContext): UiChild {
  const basket = ctx.channel(Basket);
  const selection = ctx.inject(Selection);
  const line = inputs.line;

  return (
    <row gap={8} y="center">
      <Button
        label={computed(() => line.value.name)}
        variant={computed(() => (selection.productId.value === line.value.id ? 'tonal' : 'plain'))}
        onClick={() => (selection.productId.value = line.value.id)}
      />
      <box flexGrow={1} />
      <Button
        label={computed(() => `One fewer ${line.value.name}`)}
        size="small"
        variant="outlined"
        onClick={() => basket.send.remove(line.value.id)}>
        <text text="−" textStyle="label" />
      </Button>
      <text text={computed(() => String(line.value.quantity))} textStyle="body" width={20} textAlign="center" />
      <Button
        label={computed(() => `One more ${line.value.name}`)}
        size="small"
        variant="outlined"
        onClick={() => basket.send.add(line.value.id)}>
        <text text="+" textStyle="label" />
      </Button>
    </row>
  );
}
// #endregion send

// #region read
/**
 * The second panel. It reads the same view keys and the same service as
 * the first, and knows where neither of them lives. A view key is an
 * input cell, so it binds and computes like any input.
 */
function Summary(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const basket = ctx.channel(Basket);
  const selection = ctx.inject(Selection);
  const items = computed(() => basket.view.lines.value.reduce((sum, line) => sum + line.quantity, 0));
  const chosen = computed(() => CATALOGUE.find(product => product.id === selection.productId.value));

  return (
    <column gap={6} flexGrow={1} flexBasis={150} padding={14} borderRadius={10} backgroundColor="surfaceSunken">
      <text text={basket.view.total} textStyle="headline" />
      <text text={computed(() => `${items.value} in the basket`)} textStyle="bodySmall" color="textMuted" />
      <text
        text={computed(() =>
          chosen.value === undefined
            ? 'Choose a product to see its details.'
            : `${chosen.value.name}: ${chosen.value.glaze} glaze, ${chosen.value.stock} in stock`
        )}
        textStyle="bodySmall"
      />
    </column>
  );
}
// #endregion read

/** Two panels, one basket. Neither panel passes anything to the other. */
export function StateScreen(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const basket = ctx.channel(Basket);

  return (
    <row gap={16} padding={16} y="start" flexWrap="wrap" width={percent(100)} height={percent(100)}>
      <column
        gap={6}
        flexGrow={2}
        flexBasis={260}
        padding={12}
        borderRadius={10}
        borderWidth={1}
        borderColor="borderSubtle"
        backgroundColor="surface">
        <Each of={basket.view.lines} by="id">
          {line => <Line line={line} />}
        </Each>
      </column>
      <Summary />
    </row>
  );
}
