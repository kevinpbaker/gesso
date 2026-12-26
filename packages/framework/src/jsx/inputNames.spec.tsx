import { describe, expect, it } from 'vitest';

import { type UiNode } from 'gesso-core';
import { UiGraph, UiGraphBuilder } from 'gesso-core/internal';
import { map } from 'rxjs/operators';

import { Component } from '../Component';
import { ComponentHostResolver } from '../ComponentHostResolver';
import { Define, Input } from '../decorators';
import { input } from '../Input';
import type { Inputs } from '../FunctionComponent';
import { ServiceRegistry } from '../service/ServiceRegistry';

/** A card that lays itself out from the size it is given, as a dashboard's do. */
function Card(inputs: Inputs<{ width: number; height: number; label: string }>) {
  return (
    <column width={inputs.width.value} height={inputs.height.value}>
      <text>{`${inputs.label.value} ${inputs.width.value}x${inputs.height.value}`}</text>
    </column>
  );
}

@Define('sized-bar')
class SizedBar extends Component {
  @Input() width = input(10);

  override render() {
    return <text>{this.width.pipe(map(w => `bar ${w}`))}</text>;
  }
}

function texts(node: UiNode): unknown[] {
  const found: unknown[] = [];
  const walk = (at: UiNode): void => {
    const text = at.getProperty('text');
    if (text !== undefined) found.push(text);
    for (let child = at.firstChild; child !== null; child = child.nextSibling) walk(child);
  };
  walk(node);
  return found;
}

describe('an input named as a layout property', () => {
  it('reaches the component, as any other input does', () => {
    const graph = new UiGraph();
    const builder = new UiGraphBuilder(graph, { components: new ComponentHostResolver(new ServiceRegistry()) });
    const root = builder.build(
      <row>
        <Card width={120} height={40} label="card" />
        <SizedBar width={64} />
      </row>
    );
    expect(texts(root)).toEqual(['card 120x40', 'bar 64']);
  });
});
