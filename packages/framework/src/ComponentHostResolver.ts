import type { ComponentLikeElement, UiChild, UiNode } from 'gesso-core';
import type { ComponentResolver } from 'gesso-core/internal';
import type { ComponentElement } from './ComponentElement';
import { ComponentHost, type InputFailed } from './ComponentHost';
import { ChannelRegistry } from './channel/ChannelRegistry';
import { ServiceRegistry } from './service/ServiceRegistry';

/**
 * Mounts framework components on behalf of UiGraphBuilder.
 *
 * This is the framework's half of the ComponentResolver contract. It
 * holds no opinion about tree structure or identity: the builder
 * assigns every component slot a stable anchor id and this class
 * simply keeps one ComponentHost per live id.
 *
 * Replaces the former ComponentRenderer pre-pass, which resolved the
 * whole tree before graph construction and therefore could not mount
 * a component that appeared inside an observable child.
 */
export class ComponentHostResolver implements ComponentResolver {
  private readonly hosts = new Map<string, ComponentHost>();
  private pendingMounts: ComponentHost[] = [];
  /** Hears every input here whose stream failed: the runtime reports it as it does a property's. */
  inputFailed: InputFailed | null = null;

  constructor(
    private readonly services: ServiceRegistry = new ServiceRegistry(),
    private readonly channels: ChannelRegistry = new ChannelRegistry()
  ) {}

  resolve(element: ComponentLikeElement, anchorId: string, anchor?: UiNode): UiChild {
    let host = this.hosts.get(anchorId);

    if (host !== undefined && host.component !== element.component) {
      // The slot changed component type. The old instance cannot be
      // reused, so retire it and mount a fresh one in its place.
      host.dispose();
      this.hosts.delete(anchorId);
      host = undefined;
    }

    if (host === undefined) {
      host = new ComponentHost(
        element as ComponentElement,
        this.services,
        this.channels,
        anchor ?? null,
        this.inputFailed
      );
      this.hosts.set(anchorId, host);
      this.pendingMounts.push(host);
    } else {
      host.updateProps(element.props);
    }

    return host.render();
  }

  release(anchorId: string): void {
    this.retire(anchorId)?.();
  }

  retire(anchorId: string): (() => void) | null {
    const host = this.hosts.get(anchorId);
    if (host === undefined) {
      // Not every Fragment is a component anchor; observable children
      // use them too.
      return null;
    }
    this.hosts.delete(anchorId);
    // A host queued for mounting but removed within the same pass must
    // never receive onMount().
    if (this.pendingMounts.length > 0) {
      this.pendingMounts = this.pendingMounts.filter(pending => pending !== host);
    }
    return () => host.dispose();
  }

  flushMounts(): void {
    if (this.pendingMounts.length === 0) {
      return;
    }
    const pending = this.pendingMounts;
    this.pendingMounts = [];
    for (const host of pending) {
      host.mount();
    }
  }

  /**
   * Releases every live host.
   *
   * Used when tearing down a whole app, where the graph is discarded
   * wholesale rather than reconciled down to nothing.
   */
  dispose(): void {
    const hosts = [...this.hosts.values()];
    this.hosts.clear();
    this.pendingMounts = [];
    for (const host of hosts) {
      host.dispose();
    }
  }

  /**
   * Number of live component instances. Intended for tests and devtools.
   */
  get size(): number {
    return this.hosts.size;
  }

  /**
   * The component mounted at an anchor id, for the inspector.
   *
   * The anchor is the component's identity (`UiGraphBuilder` gives
   * every component slot one), so this is the whole of the link
   * between a node and the component that rendered it. Nothing else
   * holds it, which is why the inspector has to ask here.
   */
  hostFor(anchorId: string): ComponentHost | undefined {
    return this.hosts.get(anchorId);
  }
}
