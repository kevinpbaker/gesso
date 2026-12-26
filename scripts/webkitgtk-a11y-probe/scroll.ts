import { Button, Column, ScrollView, percent } from '../../packages/core/src/index.ts';
import { LazyList } from '../../packages/components/src/index.ts';
import { createComponent, renderRoot } from '../../packages/framework/src/index.ts';

/**
 * The probe's second screen, for a screen reader asking for something out
 * of sight to be shown: a column of forty buttons in a box four high, and
 * a list of five hundred, of which only the ones near are there at all.
 */
const row = (name: string) => Button({ key: name, text: name, height: 30, flexShrink: 0 });

renderRoot(
  Column(
    { gap: 10, padding: 10, width: percent(100), height: percent(100), backgroundColor: '#f4f4f4' },
    Button({ text: 'First' }),
    ScrollView(
      { label: 'Lines', role: 'group', width: 300, height: 120, flexShrink: 0 },
      ...Array.from({ length: 40 }, (_, index) => row(`Line ${index}`))
    ),
    createComponent(LazyList, {
      label: 'Orders',
      count: 500,
      estimatedItemExtent: 30,
      width: 300,
      height: 150,
      item: index => row(`Order ${index}`)
    })
  )
);
