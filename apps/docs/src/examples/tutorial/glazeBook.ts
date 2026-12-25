// src/glazeBook.ts
import { computed, internalState, persisted, serve, type StorageAdapter } from 'gesso-framework/worker';

import { Glazes, type Glaze } from './glazes';

/** What the list shows the first time the app is opened. */
const SAMPLES: readonly Glaze[] = [
  { id: 'celadon', name: 'Celadon', temperature: 1260, result: 'Keep', note: 'Pools well in carved lines.' },
  { id: 'rutile-blue', name: 'Rutile blue', temperature: 1220, result: 'Untested', note: '' },
  { id: 'iron-red', name: 'Iron red', temperature: 1240, result: 'Drop', note: 'Too thick. It ran onto the shelf.' }
];

/** The glaze notes: what the screens read, and what each command does. */
export function glazeBook(storage: StorageAdapter) {
  const book = persisted(storage, 'glazes', { initial: SAMPLES });
  const opening = internalState(true);
  void book.hydrated.then(() => (opening.value = false));

  return serve(Glazes, {
    view: {
      list: book.value,
      opening,
      problem: computed(() => book.error.value ?? book.saveError.value)
    },
    commands: {
      add: glaze => book.set([glaze, ...book.current]),
      change: (id, changes) =>
        book.set(book.current.map(glaze => (glaze.id === id ? { ...glaze, ...changes } : glaze))),
      remove: id => book.set(book.current.filter(glaze => glaze.id !== id))
    }
  });
}
