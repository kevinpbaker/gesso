// src/App.spec.ts
import { createChannelRegistry, createComponent, MemoryStorage } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { expect, test, vi } from 'vitest';

import { App } from './App';
import { glazeBook } from './glazeBook';
import { GlazeList } from './GlazeList';
import { GlazePage } from './GlazePage';
import { NewGlaze } from './NewGlaze';

function open(storage: MemoryStorage) {
  return renderTest(createComponent(App, {}), {
    channels: createChannelRegistry([glazeBook(storage)]).registry,
    routes: { routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList }
  });
}

test('a new glaze is on the list, and still there the next time', async () => {
  const storage = new MemoryStorage();
  const app = open(storage);
  app.fireEvent.click(app.getByRole('link', { name: 'New glaze' }));
  app.fireEvent.focus(await app.findByRole('textbox', { name: 'Name' }));
  app.fireEvent.type('Oribe green');
  app.fireEvent.click(app.getByRole('button', { name: 'Add glaze' }));
  await app.findByRole('link', { name: 'Oribe green' });

  // A change is written a moment after it is made.
  await vi.waitFor(async () => expect((await storage.read('glazes')).value).toContain('Oribe green'));
  const again = open(storage);
  await again.findByRole('link', { name: 'Oribe green' });
});
