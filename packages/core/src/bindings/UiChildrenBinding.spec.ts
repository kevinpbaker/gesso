import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UiChild } from '../composition/UiElement';
import { onBuildFailure, type UiBuildFailure } from '../graph/BuildFailures';
import { UiGraph } from '../graph/UiGraph';
import { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { UiChildrenBinding } from './UiChildrenBinding';

describe('UiChildrenBinding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says what failed and where it is written before the node ids', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const deep = `root:${Array.from({ length: 40 }, (_, i) => i).join(':')}`;
    const parent = new UiNode(deep, UiNodeType.Box);
    const graph = Object.assign(new UiGraph(), { getNode: (id: string) => (id === deep ? parent : undefined) });
    const builder = {
      sourceOf: (node: UiNode) =>
        node === parent ? { fileName: 'src/Card.tsx', lineNumber: 12, columnNumber: 5 } : undefined
    };
    const children = new Subject<UiChild>();
    const binding = new UiChildrenBinding(7, deep, `${deep}:fragment:0`, children, graph, builder as never);
    binding.connect();

    children.error(new ReferenceError('pressOnKeys is not defined'));

    const said = String(error.mock.calls[0][0]);
    expect(
      said.startsWith(
        'Children binding 7 failed: ReferenceError: pressOnKeys is not defined. The element is written at src/Card.tsx:12:5. ('
      )
    ).toBe(true);
    expect(said).toContain(`(${deep} → ${deep}:fragment:0)`);
  });

  it('says what failed when what it was sent cannot be built, and builds what it is sent next', () => {
    // A throw while building went to RxJS as an unhandled error: the children were not drawn, and nothing said so.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const parent = new UiNode('root:1', UiNodeType.Box);
    const fragment = new UiNode('root:1:fragment:0', UiNodeType.Fragment);
    const graph = Object.assign(new UiGraph(), {
      getNode: (id: string) => (id === 'root:1' ? parent : undefined),
      requireNode: (id: string) => (id === 'root:1' ? parent : fragment),
      markDirty: () => undefined
    });
    const built: unknown[] = [];
    const builder = {
      sourceOf: (node: UiNode) =>
        node === parent ? { fileName: 'src/Card.tsx', lineNumber: 3, columnNumber: 1 } : undefined,
      reconcileChildren: (_node: UiNode, definitions: readonly UiChild[]) => {
        if ((definitions[0] as unknown) === 'bad') {
          throw new Error("Event prop 'onClick' on node 'root:1:0' must be a function, got string.");
        }
        built.push(...definitions);
        return { changed: true };
      }
    };
    const children = new Subject<UiChild>();
    const binding = new UiChildrenBinding(9, 'root:1', 'root:1:fragment:0', children, graph, builder as never);
    binding.connect();

    expect(() => children.next('bad' as never)).not.toThrow();
    expect(String(error.mock.calls[0][0])).toMatch(
      /^Children binding 9 failed: Error: Event prop 'onClick' on node 'root:1:0' must be a function, got string\.\. The element is written at src\/Card\.tsx:3:1\./
    );
    children.next('good' as never);
    expect(built).toEqual(['good']);
  });

  it('tells what hears build failures which node failed, and what the console says', () => {
    // A design editor draws other apps' components in its frames: one whose stream throws was drawn blank, said only in the console.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const parent = new UiNode('root:2', UiNodeType.Box);
    const graph = Object.assign(new UiGraph(), { getNode: (id: string) => (id === 'root:2' ? parent : undefined) });
    const builder = { sourceOf: () => undefined };
    const heard: UiBuildFailure[] = [];
    const stop = onBuildFailure(failure => heard.push(failure));
    const children = new Subject<UiChild>();
    const binding = new UiChildrenBinding(11, 'root:2', 'root:2:fragment:0', children, graph, builder as never);
    binding.connect();
    const thrown = new TypeError("Cannot read properties of undefined (reading 'map')");

    children.error(thrown);
    stop();
    children.error(thrown);

    expect(heard).toHaveLength(1);
    expect(heard[0]!.nodeId).toBe('root:2');
    expect(heard[0]!.node).toBe(parent);
    expect(heard[0]!.error).toBe(thrown);
    expect(heard[0]!.message).toMatch(
      /^Children binding 11 failed: TypeError: Cannot read properties of undefined \(reading 'map'\)\./
    );
  });
});
