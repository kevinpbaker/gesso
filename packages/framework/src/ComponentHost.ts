import { concat, of, skip, Subscription, type Observable } from 'rxjs';
import { bounds, type BoundsCell } from './bounds';
import { ChannelRegistry } from './channel/ChannelRegistry';
import { ServiceRegistry } from './service/ServiceRegistry';
import type { ChannelReplica } from './channel/ChannelReplica';
import type { ChannelToken, CommandMap } from './channel/ChannelToken';

import { type UiChild, type UiEnvironmentKey, type UiNode } from 'gesso-core';
import { isObservable } from 'gesso-core/internal';
import { forceInput, InputCell, isOutputTarget, outputTargetOf, withBodyOf } from './Input';
import type { Component } from './Component';
import { type ComponentElement } from './ComponentElement';
import {
  type ClassComponent,
  type ComponentContext,
  type ComponentType,
  type FunctionComponent,
  isClassComponent
} from './FunctionComponent';
import { getComponentMetadata } from './metadata';
import { withLiveInputs } from './liveInput';
import { startingInputsFor } from './startingInputsKey';

/** Told of a component's input whose stream failed, with the component's node. */
export type InputFailed = (anchor: UiNode, component: string, input: string, error: unknown) => void;

/**
 * Owns a single component instance and its lifecycle.
 *
 * The host is responsible for:
 *   - instantiating the component class, or preparing a function's
 *     input cells and context
 *   - feeding parent props into input cells
 *   - resolving injected services
 *   - validating that @State fields are initialized
 *   - calling render() (or the function) exactly once and caching its output
 *   - invoking onMount / onUnmount hooks
 *   - owning subscriptions that must not outlive the component
 *
 * A host is created and released by the ComponentHostResolver, which
 * in turn is driven by graph reconciliation. The host never decides
 * when it lives or dies.
 *
 * A functional component is a class component with its `render()` in
 * the function and its inputs in the props record: the record hands
 * out one InputCell per prop name, created on first access, and the
 * host keeps every cell it handed out fed from the parent's props.
 */
export class ComponentHost<P extends Record<string, unknown> = Record<string, unknown>> {
  /** The class instance; undefined for a functional component. */
  readonly instance: Component | undefined;
  readonly element: ComponentElement<P>;

  /**
   * Subscriptions the framework opened on the component's behalf.
   *
   * Anything added here is torn down in dispose(), after onUnmount()
   * has had a chance to run against a still-live component.
   */
  readonly subscriptions = new Subscription();

  private mounted = false;
  private output: UiChild | undefined;

  /**
   * What the parent most recently supplied for each input, so an
   * unchanged Observable is not resubscribed on every reconcile.
   */
  private readonly inputSources = new Map<string, unknown>();

  /** Live subscription per Observable-valued input. */
  private readonly inputSubscriptions = new Map<string, Subscription>();

  /** A functional component's cells, by prop name, as they were handed out. */
  private readonly functionalCells = new Map<string, InputCell<unknown>>();

  /**
   * Inputs it is drawn with over its parent's, from a `StartingInputs`
   * above it when it was made: a moment of a screen, a tour's second
   * step. A preview goes over these, and ending one comes back to them.
   */
  private started: Record<string, unknown> | null;
  /** What the parent passed for each started input at birth: a new value from it takes over. */
  private readonly startedOver = new Map<string, unknown>();
  /** A started input the parent passes as a stream: the start, then the stream's changes; one per input, so it is not resubscribed. */
  private readonly startedStreams = new Map<string, Observable<unknown>>();
  /** What the component says it holds now, by input; see `liveInput`. */
  private readonly live = new Map<string, () => unknown>();

  /** Inputs a tool draws the component with over its parent's, until it ends them; see `previewInputs`. */
  private previewed: Readonly<Record<string, unknown>> | null = null;

  /** A class's input values from before they were previewed, for the ones its parent does not pass. */
  private readonly beforePreview = new Map<string, unknown>();
  /** The same, for the inputs `startInputs` started that its parent does not pass. */
  private readonly beforeStart = new Map<string, unknown>();
  private readonly mountHooks: Array<() => void> = [];
  private readonly unmountHooks: Array<() => void> = [];
  /** True only while the component function runs; hooks may register then. */
  private rendering = false;

  constructor(
    element: ComponentElement<P>,
    private readonly services: ServiceRegistry = new ServiceRegistry(),
    private readonly channels: ChannelRegistry = new ChannelRegistry(),
    /** The slot's node, under its parent, for `ctx.environment`; null for a host made outside a tree. */
    private readonly anchor: UiNode | null = null,
    /** Hears an input whose stream failed; without it the failure is the thread's, as an unhandled one is. */
    private readonly inputFailed: InputFailed | null = null
  ) {
    this.element = element;
    const started = startingInputsFor(anchor, element.tag);
    this.started = started === null ? null : { ...started };
    for (const name of Object.keys(this.started ?? {})) {
      this.startedOver.set(name, (element.props as Record<string, unknown>)[name]);
    }
    if (isClassComponent(element.component)) {
      this.instance = new element.component();
      this.validateInputs();
      this.wireInputs();
      this.wireInjects();
      this.wireChannels();
    } else {
      this.instance = undefined;
    }
  }

  /** The class or function this host mounts. */
  get component(): ComponentType {
    return this.element.component;
  }

  /**
   * Returns what the component renders.
   *
   * render() is invoked exactly once per instance. Subsequent calls
   * return the cached output, because updates are expressed through
   * observable props and children rather than by re-rendering.
   */
  render(): UiChild {
    if (this.output === undefined) {
      this.output = this.instance !== undefined ? this.instance.render() : this.renderFunction();
    }
    return this.output;
  }

  mount(): void {
    if (this.mounted) {
      return;
    }
    this.mounted = true;
    this.instance?.onMount?.();
    for (const hook of this.mountHooks) {
      hook();
    }
  }

  /**
   * Runs onUnmount() and tears down framework-owned subscriptions.
   */
  dispose(): void {
    if (this.mounted) {
      this.mounted = false;
      this.instance?.onUnmount?.();
      for (const hook of this.unmountHooks) {
        hook();
      }
    }
    this.subscriptions.unsubscribe();
    // Completing the cells ends anything derived from them, such as the
    // defaulted cells `input(props.x, fallback)` returns.
    for (const cell of this.functionalCells.values()) {
      cell.complete();
    }
  }

  /**
   * Feeds new parent props into the input cells.
   *
   * The rendered tree is not rebuilt. Because inputs are cells and
   * render() bound them into the tree, pushing a new value through the
   * cell is what updates the output.
   */
  updateProps(props: P): void {
    (this.element as { props: P }).props = props;
    if (this.instance !== undefined) {
      this.wireInputs();
      return;
    }
    for (const [name, cell] of this.functionalCells) {
      this.applyInput(name, cell, this.providedFor(name), true);
    }
  }

  /**
   * Feeds the inputs `values` names from them instead of from the
   * parent, until a call with null hands them back to the parent: a
   * design tool showing one of a component's states on the live tree.
   * A later call replaces the earlier one; a new prop from the parent
   * for a previewed input waits until the preview ends.
   *
   * Each input a preview starts or ends is handed its value even when
   * it holds that value already, as a new value from the parent is: a
   * control that owns what it was started at (`controlled`) starts
   * again from it, rather than keeping what a person turned it to.
   */
  previewInputs(values: Readonly<Record<string, unknown>> | null): void {
    const names = new Set([...Object.keys(this.previewed ?? {}), ...Object.keys(values ?? {})]);
    if (this.instance !== undefined) {
      // A class keeps its own default for an input its parent leaves
      // out, which a preview writes over: kept here, and given back.
      const cells = this.instance as unknown as Record<string, InputCell<unknown>>;
      const inputs = new Set(getComponentMetadata(this.element.component).inputs);
      for (const name of Object.keys(values ?? {})) {
        if (inputs.has(name) && !this.beforePreview.has(name)) {
          this.beforePreview.set(name, cells[name]!.getValue());
        }
      }
      this.previewed = values;
      this.wireInputs(names);
      for (const [name, value] of this.beforePreview) {
        if (values === null || !Object.hasOwn(values, name)) {
          this.beforePreview.delete(name);
          if (this.providedFor(name) === undefined) {
            cells[name]!.next(value);
          }
        }
      }
      return;
    }
    this.previewed = values;
    for (const name of names) {
      const cell = this.functionalCells.get(name);
      if (cell !== undefined) {
        this.applyInput(name, cell, this.providedFor(name), true, true);
      }
    }
  }

  /**
   * Starts the inputs `values` names again from them, live, as a
   * `StartingInputs` above starts a component when it is made: each is
   * the parent's again once the parent passes something new for it, so
   * a sheet a design tool started open still closes when its own Close
   * is pressed. A later call replaces the earlier one, and the inputs it
   * no longer names are the parent's again; null hands every one back.
   *
   * What a design tool's player does when the next step of a flow is
   * the same screen at another moment: the tree stays, and what the step
   * changes moves to it, a tour gliding to its next stop rather than the
   * screen being built again. Like a preview, each input it starts or
   * hands back is handed its value even when it holds it already.
   */
  startInputs(values: Readonly<Record<string, unknown>> | null): void {
    const names = new Set([...Object.keys(this.started ?? {}), ...Object.keys(values ?? {})]);
    const props = this.element.props as Record<string, unknown>;
    if (this.instance !== undefined) {
      // A class keeps its own default for an input its parent leaves
      // out, which a start writes over: kept here, and given back.
      const cells = this.instance as unknown as Record<string, InputCell<unknown>>;
      const inputs = new Set(getComponentMetadata(this.element.component).inputs);
      for (const name of Object.keys(values ?? {})) {
        if (inputs.has(name) && !this.beforeStart.has(name) && props[name] === undefined) {
          this.beforeStart.set(name, cells[name]!.getValue());
        }
      }
      this.restart(values, props);
      this.wireInputs(names);
      for (const [name, value] of this.beforeStart) {
        if (values === null || !Object.hasOwn(values, name)) {
          this.beforeStart.delete(name);
          if (this.providedFor(name) === undefined) {
            cells[name]!.next(value);
          }
        }
      }
      return;
    }
    this.restart(values, props);
    for (const name of names) {
      const cell = this.functionalCells.get(name);
      if (cell !== undefined) {
        this.applyInput(name, cell, this.providedFor(name), true, true);
      }
    }
  }

  /** Puts `values` in place of what the component was started with, over what the parent passes now. */
  private restart(values: Readonly<Record<string, unknown>> | null, props: Record<string, unknown>): void {
    this.started = values === null ? null : { ...values };
    this.startedOver.clear();
    this.startedStreams.clear();
    for (const name of Object.keys(values ?? {})) {
      this.startedOver.set(name, props[name]);
    }
  }

  /** What an input is fed from: a preview's value for it, else what it was started with, else the parent's prop. */
  private providedFor(name: string): unknown {
    if (this.previewed !== null && Object.hasOwn(this.previewed, name)) {
      return this.previewed[name];
    }
    const parent = (this.element.props as Record<string, unknown>)[name];
    if (this.started !== null && Object.hasOwn(this.started, name)) {
      // A start, not a hold: once the parent passes something new, it is
      // the parent's again, as a dialog saved open closes when its owner
      // closes it.
      if (parent !== this.startedOver.get(name)) {
        delete this.started[name];
        this.startedStreams.delete(name);
        return parent;
      }
      if (isObservable(parent)) {
        let stream = this.startedStreams.get(name);
        if (stream === undefined) {
          stream = concat(of(this.started[name]), parent.pipe(skip(1)));
          this.startedStreams.set(name, stream);
        }
        return stream;
      }
      return this.started[name];
    }
    return (this.element.props as Record<string, unknown>)[name];
  }

  private renderFunction(): UiChild {
    const component = this.element.component as FunctionComponent<Record<string, unknown>>;
    const context = this.createContext();
    this.rendering = true;
    try {
      return withLiveInputs(this.live, () =>
        withBodyOf(this.element.tag, () => component(this.createInputRecord(), context))
      );
    } finally {
      this.rendering = false;
    }
  }

  /**
   * The props record a functional component reads: a cell per name,
   * created when first asked for and fed from the parent's props.
   *
   * Creating cells on demand is what lets the parent omit a prop
   * without the function having to check for a missing cell, and lets
   * a cell asked for later — in an event handler, say — still be live.
   */
  private createInputRecord(): Record<string, InputCell<unknown>> {
    const cellFor = (name: string): InputCell<unknown> => {
      let cell = this.functionalCells.get(name);
      if (cell === undefined) {
        cell = new InputCell<unknown>(undefined);
        cell.label = `${this.element.tag}.${name}`;
        cell.writtenAt = this.element.source;
        this.functionalCells.set(name, cell);
        this.applyInput(name, cell, this.providedFor(name), true);
      }
      return cell;
    };
    return new Proxy({} as Record<string, InputCell<unknown>>, {
      get: (_target, name) => (typeof name === 'string' ? cellFor(name) : undefined),
      has: (_target, name) => typeof name === 'string',
      // Every name it is fed, from a preview and a start as well as from the parent: a control
      // that reads only the names given (`layoutOf`) must still see a width a preview supplies.
      ownKeys: () =>
        Array.from(
          new Set([
            ...Object.keys(this.element.props),
            ...Object.keys(this.previewed ?? {}),
            ...Object.keys(this.started ?? {}),
            ...this.functionalCells.keys()
          ])
        ),
      getOwnPropertyDescriptor: (_target, name) =>
        typeof name === 'string'
          ? { value: cellFor(name), enumerable: true, configurable: true, writable: false }
          : undefined,
      set: (_target, name) => {
        throw new Error(
          `Component '${this.element.tag}' tried to assign inputs.${String(name)}. ` +
            `Inputs are cells written by the host; read inputs.${String(name)}.value or bind the cell.`
        );
      }
    });
  }

  private createContext(): ComponentContext {
    const requireRendering = (method: string): void => {
      if (!this.rendering) {
        throw new Error(
          `Component '${this.element.tag}' called ctx.${method}() outside its function body. ` +
            `Register lifecycle hooks while the component function runs.`
        );
      }
    };
    return {
      inject: <S extends object>(ServiceClass: new () => S): S => this.services.get(ServiceClass),
      channel: <V extends object, C extends object>(token: ChannelToken<V, C>): ChannelReplica<V, C> =>
        this.channels.get(token),
      onMount: hook => {
        requireRendering('onMount');
        this.mountHooks.push(hook);
      },
      onUnmount: hook => {
        requireRendering('onUnmount');
        this.unmountHooks.push(hook);
      },
      effect: <T>(source: Observable<T>, run: (value: T) => void): Subscription => {
        // Not guarded by `requireRendering`: a teardown may be
        // registered at any point up to disposal, and adding one to a
        // Subscription that has already been torn down tears the new
        // one down at once, which is the right answer for a component
        // that has gone.
        const subscription = source.subscribe(value => run(value));
        this.subscriptions.add(subscription);
        return subscription;
      },
      bounds: (label?: string): BoundsCell => {
        const cell = bounds(label ?? `${this.element.tag}.bounds`);
        this.subscriptions.add(() => cell.complete());
        return cell;
      },
      environment: <T>(key: UiEnvironmentKey<T>): T => {
        // The anchor is under its parent before the body runs, and a
        // node the builder made in this pass already carries what it
        // will inherit, so the nearest environment up is the one.
        for (let at: UiNode | null = this.anchor; at !== null; at = at.parent) {
          if (at.environment !== null) {
            return at.environment.get(key);
          }
        }
        return key.defaultValue;
      }
    };
  }

  private wireInputs(forced: ReadonlySet<string> = new Set()): void {
    const metadata = getComponentMetadata(this.element.component);
    for (const inputName of metadata.inputs) {
      const cell = (this.instance as unknown as Record<string, InputCell<unknown>>)[inputName];
      cell.label ??= `${metadata.tag}.${inputName}`;
      this.applyInput(inputName, cell, this.providedFor(inputName), false, forced.has(inputName));
    }
  }

  /** What the component says each of its inputs holds now; see `liveInput`. */
  liveInputs(): ReadonlyMap<string, unknown> {
    return new Map([...this.live].map(([name, read]) => [name, read()]));
  }

  /**
   * What the parent most recently supplied for each input, as given:
   * a value, an element or a stream, whether or not the component has
   * read it yet. For a tool reading the tree, such as the inspector's
   * owner report; nothing here changes it.
   */
  suppliedInputs(): ReadonlyMap<string, unknown> {
    const props = this.element.props as Record<string, unknown>;
    return new Map(Object.entries(props).filter(([name]) => name !== 'key' && name !== 'ref'));
  }

  /**
   * Connects one input cell to whatever the parent supplied.
   *
   * For a class, an absent prop leaves the cell's default in place, so
   * a parent that does not mention an input never clobbers it. For a
   * function the cell has no default of its own — `input(cell,
   * fallback)` supplies one — so a prop the parent stops passing is
   * pushed through as `undefined`, which re-applies the fallback.
   */
  private applyInput(
    inputName: string,
    cell: InputCell<unknown>,
    provided: unknown,
    resetWhenAbsent: boolean,
    force = false
  ): void {
    if (!force && this.inputSources.has(inputName) && this.inputSources.get(inputName) === provided) {
      return;
    }

    const previous = this.inputSubscriptions.get(inputName);
    if (previous !== undefined) {
      previous.unsubscribe();
      this.subscriptions.remove(previous);
      this.inputSubscriptions.delete(inputName);
    }

    const hadSource = this.inputSources.has(inputName) && this.inputSources.get(inputName) !== undefined;
    this.inputSources.set(inputName, provided);

    if (provided === undefined) {
      if (resetWhenAbsent && hadSource) {
        cell.next(undefined);
      }
      return;
    }

    if (isOutputTarget(provided)) {
      // The parent wants the child's output as a stream: the cell holds
      // a handler that forwards to the target, and `emit` calls it.
      const target = outputTargetOf(provided);
      cell.next((value: unknown) => target.next(value));
      return;
    }

    if (isObservable(provided)) {
      // Forced, the first value goes through even when the cell holds it.
      let first = force;
      const subscription = provided.subscribe({
        next: value => {
          if (first) {
            first = false;
            forceInput(cell, value);
          } else {
            pushInput(cell, value);
          }
        },
        // The input keeps its last value, as a property does whose stream failed.
        error: error => {
          if (this.inputFailed === null || this.anchor === null) {
            throw error;
          }
          this.inputFailed(this.anchor, this.element.tag, inputName, error);
        }
      });
      this.inputSubscriptions.set(inputName, subscription);
      this.subscriptions.add(subscription);
      return;
    }

    if (force) {
      forceInput(cell, provided);
    } else {
      pushInput(cell, provided);
    }
  }

  private validateInputs(): void {
    const metadata = getComponentMetadata(this.element.component);
    for (const inputName of metadata.inputs) {
      const value = (this.instance as unknown as Record<string, unknown>)[inputName];
      if (!(value instanceof InputCell)) {
        throw new Error(
          `Component '${metadata.tag}' declares @Input() '${inputName}' but it is not an input cell. ` +
            `Initialize it with input(defaultValue).`
        );
      }
    }
  }

  /**
   * Resolves `@Channel(token)` properties to their replicas.
   *
   * Alongside `wireInjects` rather than inside it: a store is a class
   * this thread owns, a channel is a name the other side answers to,
   * and only one of the two survives the barrier design.
   */
  private wireChannels(): void {
    const metadata = getComponentMetadata(this.element.component);
    for (const [propertyName, token] of metadata.channels) {
      (this.instance as unknown as Record<string, unknown>)[propertyName] = this.channels.get(
        token as ChannelToken<object, CommandMap>
      );
    }
  }

  private wireInjects(): void {
    const metadata = getComponentMetadata(this.element.component);
    for (const [propertyName, ServiceClass] of metadata.injects) {
      const service = this.services.get(ServiceClass as unknown as new () => object);
      (this.instance as unknown as Record<string, unknown>)[propertyName] = service;
    }
  }
}

export type { ClassComponent };

/**
 * Hands an input cell a value from its parent, unless it already holds
 * that very value.
 *
 * A parent that re-renders hands every child its props again, and a
 * prop that is an Observable built in the parent's render is a new
 * source each time, which re-subscribes and replays the current value.
 * Pushed through regardless, that replay re-ran every binding derived
 * from the input. In the issue tracker's editor, inserting one block
 * re-rendered the list of 2,868, each replay rebuilt its block's text
 * runs as a new array, and every editable on the page was re-measured:
 * 12,912 nodes for one Enter. Values that cross into a component are
 * treated as immutable everywhere else in the framework (bindings hold
 * on to them, patches share structure), so the same reference is the
 * same value and there is nothing to tell the child.
 */
function pushInput(cell: InputCell<unknown>, value: unknown): void {
  // `getValue`, not `value`: the getter records a read for the
  // stale-read warning, and this is the framework looking, not a body.
  const current = cell.getValue();
  if (current !== undefined && Object.is(current, value)) {
    return;
  }
  cell.next(value);
}
