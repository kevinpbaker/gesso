import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { Each, internalState } from 'gesso-framework';

import { exampleRoot } from '../../apps/docs/src/examples/ExampleRoot.tsx';
import { juniper } from '../../apps/docs/src/examples/sample/index.ts';

const PRODUCTS = juniper.products;

/**
 * A shelf taller than its panel, under a bar that does not scroll: the
 * one screen the docs examples do not have. A button that has scrolled
 * away is behind the bar, or under another button, as far as its last
 * known box can say. The link in the line above it is the other thing
 * they lack: one inside a paragraph that changes the screen it is on.
 */
function Shelf(): UiChild {
  const last = internalState('Nothing');
  return (
    <column width={percent(100)} height={percent(100)}>
      <row padding={12} gap={12} y="center" backgroundColor="surface">
        <text role="status" text={last} flexGrow={1} />
        <Button label="Clear" onClick={() => (last.value = 'Nothing')} />
      </row>
      <text
        padding={12}
        spans={[
          { text: 'Before you order, read the ' },
          { text: 'returns policy', link: { onClick: () => (last.value = 'Returns policy') } },
          { text: '.' }
        ]}
      />
      <scrollview flexGrow={1} padding={12} gap={10}>
        <Each of={PRODUCTS} by={product => product.id}>
          {product => (
            <row y="center" flexShrink={0}>
              <text text={product.name} flexGrow={1} />
              <Button label={`Reserve ${product.name}`} onClick={() => (last.value = product.name)}>
                <text text="Reserve" />
              </Button>
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}

export const shelf = exampleRoot(<Shelf />);
