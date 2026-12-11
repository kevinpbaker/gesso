import { describe, expect, it } from 'vitest';

import type { UiElement } from 'gesso-core';

import { createComponent } from '../createComponent';
import type { ComponentContext, Inputs } from '../FunctionComponent';
import { input } from '../Input';
import { createElement } from './jsx-runtime';

/**
 * A `key` after a spread, `<box {...props} key="k" />`, which the
 * compiler cannot hand to the automatic runtime: it calls
 * `createElement` from `gesso-framework` itself. hg-products' screen
 * failed to load on the missing export, and the typecheck said nothing.
 */
function Card(inputs: Inputs<{ title?: string }>, _ctx: ComponentContext) {
  return <text text={input(inputs.title, '')} />;
}

describe('createElement, for a key after a spread', () => {
  it('builds what jsx builds, from a tag compiled with a key after a spread', () => {
    const props = { gap: 4, padding: 2 };
    const element = (
      <row {...props} key="r">
        <text text="a" />
        <text text="b" />
      </row>
    ) as UiElement;
    expect(element.props).toMatchObject({ gap: 4, padding: 2, key: 'r' });
    expect(element.children).toHaveLength(2);
  });

  it('keys a component the same way, its props passed on', () => {
    const card = { title: 'Blue Dream' };
    const element = <Card {...card} key={7} />;
    const made = createComponent(Card, { title: 'Blue Dream' }, 7);
    expect(element).toMatchObject({ kind: 'component', component: Card, key: 7, props: made.props });
  });

  it('takes one child as itself and none as nothing, and keeps the source out of the props', () => {
    const one = createElement(
      'text',
      { key: 'x', __source: { fileName: 'Card.tsx', lineNumber: 3, columnNumber: 5 } },
      'Hi'
    ) as UiElement;
    expect(one.props).toMatchObject({ text: 'Hi', key: 'x' });
    expect(one.props).not.toHaveProperty('__source');
    expect(one.source).toEqual({ fileName: 'Card.tsx', lineNumber: 3, columnNumber: 5 });
    expect((createElement('box', null) as UiElement).children).toHaveLength(0);
  });
});
