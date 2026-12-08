import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UiChild } from '../composition/UiElement';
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
    const graph = { getNode: (id: string) => (id === deep ? parent : undefined) };
    const builder = {
      sourceOf: (node: UiNode) =>
        node === parent ? { fileName: 'src/Card.tsx', lineNumber: 12, columnNumber: 5 } : undefined
    };
    const children = new Subject<UiChild>();
    const binding = new UiChildrenBinding(7, deep, `${deep}:fragment:0`, children, graph as never, builder as never);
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
});
