import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  createChannelRegistry,
  createComponent,
  createShellHistory,
  MemoryStorage,
  RouterService
} from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { finishedFiles } from '../../../../scripts/lib/tutorial';
import { App } from './tutorial/App';
import { glazeBook } from './tutorial/glazeBook';
import { GlazeList } from './tutorial/GlazeList';
import { GlazePage } from './tutorial/GlazePage';
import { NewGlaze } from './tutorial/NewGlaze';

const FOLDER = join(import.meta.dirname, 'tutorial');

/** A store that answers its first read when the test says so. */
class SlowStorage extends MemoryStorage {
  answer!: () => void;
  private readonly ready = new Promise<void>(resolve => (this.answer = resolve));

  override async read(key: string) {
    await this.ready;
    return super.read(key);
  }
}

/** The app, with the shell's half of routing: a url, and somewhere to go back to. */
async function open(
  storage = new MemoryStorage()
): Promise<{ ui: Rendered; visit: (url: string) => Promise<void>; url: () => string }> {
  const ui = renderTest(createComponent(App, {}), {
    channels: createChannelRegistry([glazeBook(storage)]).registry,
    routes: { routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList }
  });
  const router = ui.runtime.services.get(RouterService);
  const history = createShellHistory({ mode: 'memory' });
  router.setHistory(history);
  history.onChange(url => router.applyUrl(url));
  await ui.settle();
  return {
    ui,
    url: () => history.url,
    visit: async url => {
      router.applyUrl(url);
      await ui.settle();
    }
  };
}

async function press(ui: Rendered, role: 'link' | 'button' | 'radio', name: string): Promise<void> {
  ui.fireEvent.click(ui.getByRole(role, { name }));
  await ui.settle();
}

const glazesOn = (ui: Rendered) =>
  ui
    .getAllByRole('link')
    .map(link => ui.getSemantics(link).label)
    .filter(name => name !== 'New glaze');

/** The text in the open glaze's Notes field. */
const noteOn = (ui: Rendered) => ui.getSemantics(ui.getByRole('textbox', { name: 'Notes' })).valueText;

/** What the tutorial tells its reader to try, step by step, and what it says will happen. */
describe('the tutorial', () => {
  it('ends with the files in the tutorial folder', () => {
    const files = finishedFiles();
    expect([...files.keys()].map(file => file.replace('src/', '')).sort()).toEqual(readdirSync(FOLDER).sort());
    for (const [file, code] of files) {
      expect(readFileSync(join(FOLDER, file.replace('src/', '')), 'utf8'), file).toBe(code);
    }
  });

  it('finds a glaze by its name', async () => {
    const { ui } = await open();
    expect(glazesOn(ui)).toEqual(['Celadon', 'Rutile blue', 'Iron red']);

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Find a glaze' }));
    ui.fireEvent.type('blue');
    await ui.settle();
    expect(glazesOn(ui)).toEqual(['Rutile blue']);
  });

  it('changes a glaze, and the list shows it', async () => {
    const { ui } = await open();
    await press(ui, 'link', 'Rutile blue');
    await press(ui, 'radio', 'Drop');
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Notes' }));
    ui.fireEvent.type('Matte where it is thin.');
    await ui.settle();

    await press(ui, 'link', 'All glazes');
    expect(ui.getAllByText('Drop')).toHaveLength(2);
    await press(ui, 'link', 'Rutile blue');
    expect(noteOn(ui)).toBe('Matte where it is thin.');
  });

  it('gives each glaze its own note when the url changes from one to the other', async () => {
    const { ui, visit } = await open();
    await visit('/glazes/celadon');
    await visit('/glazes/iron-red');
    expect(noteOn(ui)).toBe('Too thick. It ran onto the shelf.');
  });

  it('starts a note from what was saved, however long the store takes to answer', async () => {
    const storage = new SlowStorage();
    await storage.write(
      'glazes',
      JSON.stringify([{ id: 'celadon', name: 'Celadon', temperature: 1250, result: 'Drop', note: 'Crawled.' }])
    );
    const { ui, visit } = await open(storage);
    await visit('/glazes/celadon');
    expect(ui.queryByRole('textbox', { name: 'Notes' })).toBeNull();
    expect(ui.queryByText('There is no glaze here.')).toBeNull();

    storage.answer();
    await ui.findByRole('textbox', { name: 'Notes' });
    expect(noteOn(ui)).toBe('Crawled.');
  });

  it('keeps what was saved when a glaze is added before the store has answered', async () => {
    const storage = new SlowStorage();
    await storage.write(
      'glazes',
      JSON.stringify([{ id: 'ash', name: 'Ash', temperature: 1280, result: 'Keep', note: '' }])
    );
    const { ui, visit } = await open(storage);
    await visit('/new');
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Name' }));
    ui.fireEvent.type('Tenmoku');
    await press(ui, 'button', 'Add glaze');

    storage.answer();
    await ui.findByRole('link', { name: 'Tenmoku' });
    expect(glazesOn(ui)).toEqual(['Tenmoku', 'Ash']);
  });

  it('says so when a url names no glaze', async () => {
    const { ui, visit } = await open();
    await visit('/glazes/nothing');
    expect(ui.getByText('There is no glaze here.')).toBeDefined();
  });

  it('does not add a glaze with no name', async () => {
    const { ui } = await open();
    await press(ui, 'link', 'New glaze');
    await press(ui, 'button', 'Add glaze');
    expect(ui.getByText('Give the glaze a name')).toBeDefined();

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Name' }));
    ui.fireEvent.type('Oribe green');
    await press(ui, 'button', 'Add glaze');
    expect(glazesOn(ui)).toEqual(['Oribe green', 'Celadon', 'Rutile blue', 'Iron red']);
  });

  it('deletes only when the dialog is answered with Delete it', async () => {
    const { ui, url } = await open();
    await press(ui, 'link', 'Iron red');
    await press(ui, 'button', 'Delete');
    ui.fireEvent.press('Escape');
    await ui.settle();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(ui.getByRole('button', { name: 'Delete' })).toBeDefined();

    await press(ui, 'button', 'Delete');
    await press(ui, 'button', 'Delete it');
    expect(glazesOn(ui)).toEqual(['Celadon', 'Rutile blue']);
    expect(url()).toBe('/');
  });
});
