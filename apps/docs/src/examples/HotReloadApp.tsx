import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState, type ComponentContext, type Inputs } from 'gesso-framework';

/**
 * The module a hot replacement replaces, for the page on hot module
 * replacement to quote.
 *
 * A root and a service in one file, which is the arrangement that
 * makes the service question visible: replacing this module produces a
 * new `PackingQueue` class object as well as a new `PackingScreen`, so
 * the entry has to hand both over.
 */
// #region service
export class PackingQueue {
  /** Orders packed today. Survives a replacement, because the service belongs to the runtime. */
  readonly packed = internalState(0);

  pack(): void {
    this.packed.value += 1;
  }
}
// #endregion service

// #region app
/** The shipping desk: the service's count beside the screen's own. */
export function PackingScreen(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const queue = ctx.inject(PackingQueue);
  const labels = internalState(0);
  return (
    <column gap={10} padding={16} width={percent(100)}>
      <text text={computed(() => `Packed today: ${queue.packed.value}`)} textStyle="title" />
      <text text={computed(() => `Labels printed: ${labels.value}`)} textStyle="bodySmall" color="textMuted" />
      <row gap={8}>
        <Button label="Pack next order" variant="filled" tone="accent" onClick={() => queue.pack()} />
        <Button label="Print label" variant="outlined" onClick={() => labels.value++} />
      </row>
    </column>
  );
}
// #endregion app
