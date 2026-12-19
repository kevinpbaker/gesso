import { describe, expect, it } from 'vitest';

import { Column, Text, type UiChild } from 'gesso-core';
import {
  computed,
  createComponent,
  internalState,
  ServiceRegistry,
  type ComponentContext,
  type InternalState
} from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingQueue, PackingScreen } from './HotReloadApp';

const SIZE = { width: 360, height: 220 };

/** The example mounted the way its entry mounts it: the root, and its service. */
function mount(): Rendered {
  const services = new ServiceRegistry();
  services.register(PackingQueue);
  return renderTest(createComponent(PackingScreen, {}), { ...SIZE, services });
}

/**
 * What a bundler hands the entry after an edit to the module: the same
 * source evaluated again, so the class and the root are new objects
 * carrying the same names.
 *
 * The class body has no behaviour on purpose. Adoption re-keys the
 * registry to the new class object and keeps the instance the old one
 * built, so this class is never constructed. That is the page's "state
 * survives, behaviour does not", written as a type.
 */
const ReplacedQueue = class PackingQueue {
  readonly packed!: InternalState<number>;
};

/** The replaced module's root: a new function object, injecting the new class. */
function ReplacedScreen(_props: Record<string, never>, ctx: ComponentContext): UiChild {
  const queue = ctx.inject(ReplacedQueue);
  const labels = internalState(0);
  return Column(
    { gap: 8, padding: 16 },
    Text({ text: computed(() => `Packed today: ${queue.packed.value}`) }),
    Text({ text: computed(() => `Labels printed: ${labels.value}`) })
  );
}

/** Packs two orders and prints one label, so both kinds of state have something to keep. */
function work(ui: Rendered): void {
  ui.fireEvent.click(ui.getByRole('button', { name: 'Pack next order' }));
  ui.fireEvent.click(ui.getByRole('button', { name: 'Pack next order' }));
  ui.fireEvent.click(ui.getByRole('button', { name: 'Print label' }));
  ui.frame();
}

describe('the docs hot reload example', () => {
  it('draws the service’s count beside the component’s own', () => {
    const ui = mount();
    work(ui);

    expect(ui.getByText('Packed today: 2')).toBeDefined();
    expect(ui.getByText('Labels printed: 1')).toBeDefined();
  });

  it('keeps both counts when the reload hands back the same objects', () => {
    const ui = mount();
    work(ui);

    ui.runtime.reload(createComponent(PackingScreen, {}), [PackingQueue]);
    ui.frame();

    // The same function object in the same slot, so the host is reused
    // and nothing was mounted again: editing one module leaves the rest
    // of the screen alone.
    expect(ui.getByText('Packed today: 2')).toBeDefined();
    expect(ui.getByText('Labels printed: 1')).toBeDefined();
  });

  it('loses the replaced component’s state and keeps the service’s', () => {
    const ui = mount();
    work(ui);

    ui.runtime.reload(createComponent(ReplacedScreen, {}), [ReplacedQueue]);
    ui.frame();

    // The component came from the replaced module, so it was disposed
    // and mounted again, and its `internalState` went with it. The
    // service was handed over, so the registry adopted the new class
    // and kept the instance and its count.
    expect(ui.getByText('Labels printed: 0')).toBeDefined();
    expect(ui.getByText('Packed today: 2')).toBeDefined();
  });

  it('says which service to hand over when the reload forgot one', () => {
    const ui = mount();

    // The error the page quotes, and why it reads like a contradiction:
    // the name it cannot find is in the list it prints, because the
    // class object under that name is the old one.
    expect(() => ui.runtime.reload(createComponent(ReplacedScreen, {}))).toThrow(
      /Service 'PackingQueue' is not registered\..*Pass the replacement to reload\(\)/s
    );
  });
});
