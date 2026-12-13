import type { UiNode } from '../graph/UiNode';

/** The texts of one `fitText.group` in one scope, each with the size it had to shrink to on its own. */
interface FitGroup {
  readonly scope: UiNode | null;
  readonly name: string;
  /** Each member's own shrunk size; undefined for one that fits at its own size, which adds nothing. */
  readonly members: Map<UiNode, number | undefined>;
  /** The smallest of the members' sizes: the size all of them take. Undefined while none shrank. */
  size: number | undefined;
}

/**
 * The texts that shrink together (`fitText.group`), as the display app's
 * `ScaleDownService` keeps one size per `scaleDownLinkedKey`: the
 * smallest any of them had to shrink to on its own.
 *
 * Layout measures one text at a time, so a group's size can change
 * after some of its members were measured with the old one. Each change
 * lists every other member as stale; the runtime lays those out again
 * in the same frame (`LayoutEngine.takeRefits`), as the app's texts
 * hear the new size from the service's map and step to it.
 */
export class FitGroups {
  private readonly byScope = new Map<UiNode | null, Map<string, FitGroup>>();
  private readonly memberOf = new Map<UiNode, FitGroup>();
  private readonly stale = new Set<UiNode>();

  /**
   * Records `node`'s own shrunk size in its group (undefined when it
   * fits at its own size), and answers the size the group takes:
   * the smallest of its members', or undefined while none shrank.
   */
  join(node: UiNode, scope: UiNode | null, name: string, shrunk: number | undefined): number | undefined {
    let named = this.byScope.get(scope);
    if (named === undefined) {
      named = new Map();
      this.byScope.set(scope, named);
    }
    let group = named.get(name);
    if (group === undefined) {
      group = { scope, name, members: new Map(), size: undefined };
      named.set(name, group);
    }
    const was = this.memberOf.get(node);
    if (was !== undefined && was !== group) {
      this.leave(node);
    }
    group.members.set(node, shrunk);
    this.memberOf.set(node, group);
    this.settle(group, node);
    return group.size;
  }

  /** Takes `node` out of its group, if it is in one: a text that lost its group, or left the tree. */
  leave(node: UiNode): void {
    const group = this.memberOf.get(node);
    if (group === undefined) {
      return;
    }
    group.members.delete(node);
    this.memberOf.delete(node);
    this.stale.delete(node);
    if (group.members.size === 0) {
      const named = this.byScope.get(group.scope);
      named?.delete(group.name);
      if (named?.size === 0) {
        this.byScope.delete(group.scope);
      }
      return;
    }
    this.settle(group, null);
  }

  /** The members whose group's size changed since they were measured, once each. */
  takeStale(): UiNode[] {
    if (this.stale.size === 0) {
      return [];
    }
    const list = [...this.stale];
    this.stale.clear();
    return list;
  }

  /** The group's size again, and every member but `measured` stale when it changed. */
  private settle(group: FitGroup, measured: UiNode | null): void {
    let size: number | undefined;
    for (const each of group.members.values()) {
      if (each !== undefined && (size === undefined || each < size)) {
        size = each;
      }
    }
    if (size === group.size) {
      return;
    }
    group.size = size;
    for (const member of group.members.keys()) {
      if (member !== measured) {
        this.stale.add(member);
      }
    }
  }
}
