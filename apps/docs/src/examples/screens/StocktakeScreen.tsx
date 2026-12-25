import type { UiChild } from 'gesso-core';

import { juniper } from '../sample';

const LOWEST = [...juniper.products].sort((a, b) => a.stock - b.stock).slice(0, 5);

/** The five products with the fewest left. The default export, which is what `load` looks for. */
export default function StocktakeScreen(): UiChild {
  return (
    <column gap={8} maxWidth={360} x="stretch">
      <text text="Running low" textStyle="title" />
      {LOWEST.map(product => (
        <row key={product.id} gap={8}>
          <text text={product.name} flexGrow={1} />
          <text text={`${product.stock} left`} color="textMuted" />
        </row>
      ))}
    </column>
  );
}
