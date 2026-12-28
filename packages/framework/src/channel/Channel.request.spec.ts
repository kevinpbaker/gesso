import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { mutate } from '../mutate';
import { internalState } from '../InternalState';
import { resource } from '../resource';
import type { ChannelPort } from './ChannelProtocol';
import { ChannelReplica } from './ChannelReplica';
import { defineChannel, type ChannelSend, type CommandsOf } from './ChannelToken';
import { createChannelRegistry, type ChannelRegistryHandle } from './createChannelRegistry';
import { provide, type ProvidedChannel } from './provide';

interface Note {
  readonly id: string;
  readonly text: string;
}

const Notes = defineChannel('notes', {
  view: { saved: [] as readonly Note[], status: 'idle' },
  commands: {} as {
    save(note: Note): Promise<void>;
    load(id: string): Promise<Note | null>;
    count(): number;
    move(from: number, to: number): Promise<string>;
    clear(): void;
    set<K extends keyof Note>(key: K, value: Note[K]): void;
  }
});
type NotesCommands = CommandsOf<typeof Notes>;

class ConflictError extends Error {
  override name = 'ConflictError';
}

/** A store whose answers the test gives, so it decides when a save lands. */
function notesStore(overrides: Partial<NotesCommands> = {}) {
  const saved = new BehaviorSubject<readonly Note[]>([]);
  const status = new BehaviorSubject('idle');
  const commands: NotesCommands = {
    async save(note) {
      status.next('saving');
      await new Promise(resolve => setTimeout(resolve, 5));
      saved.next([...saved.value, note]);
      status.next('saved');
    },
    load: async id => saved.value.find(note => note.id === id) ?? null,
    count: () => saved.value.length,
    move: async (from, to) => `${from} to ${to}`,
    clear: () => saved.next([]),
    set: () => {},
    ...overrides
  };
  return { source: { view: { saved, status }, commands }, saved, status };
}

const NOTE: Note = { id: 'a', text: 'Buy clay' };

describe('asking a channel for the outcome of a command', () => {
  let handle: ChannelRegistryHandle | undefined;
  const errors: string[] = [];

  const serve = (overrides?: Partial<NotesCommands>) => {
    const store = notesStore(overrides);
    handle = createChannelRegistry([{ token: Notes, source: store.source }], (_name, message) => errors.push(message));
    return { ...store, notes: handle.registry.get(Notes) };
  };

  afterEach(() => {
    handle?.dispose();
    handle = undefined;
    errors.length = 0;
  });

  it('resolves once a command that waits has finished', async () => {
    const { notes, saved } = serve();
    const save = notes.request.save(NOTE);
    expect(saved.value).toEqual([]);
    await expect(save).resolves.toBeUndefined();
    expect(saved.value).toEqual([NOTE]);
  });

  it('answers with what the command returned, now or later, and takes every argument', async () => {
    const { notes } = serve();
    await notes.request.save(NOTE);
    expect(await notes.request.load('a')).toEqual(NOTE);
    expect(await notes.request.load('b')).toBeNull();
    expect(await notes.request.count()).toBe(1);
    expect(await notes.request.move(2, 5)).toBe('2 to 5');
  });

  it('answers for a command that declares nothing, so a contract need not change to be asked', async () => {
    const { notes, saved } = serve();
    await notes.request.save(NOTE);
    await expect(notes.request.clear()).resolves.toBeUndefined();
    expect(saved.value).toEqual([]);
  });

  it('rejects with the message, the name and the stack of what the command failed with', async () => {
    const { notes } = serve({
      save: async () => {
        throw new ConflictError('Somebody else changed this note.');
      },
      clear: () => {
        throw new Error('The disk is full.');
      }
    });
    const error = await notes.request.save(NOTE).then(
      () => null,
      (reason: Error) => reason
    );
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'ConflictError', message: 'Somebody else changed this note.' });
    expect(error!.stack).toContain('Channel.request.spec');
    await expect(notes.request.clear()).rejects.toThrow('The disk is full.');
    // The caller has them. Told twice, a handled failure would be in the error log as well.
    expect(errors).toEqual([]);
  });

  it('gives each answer to the request that asked, in whatever order they finish', async () => {
    const finish = new Map<string, (note: Note) => void>();
    const { notes } = serve({ load: id => new Promise(resolve => finish.set(id, resolve)) });
    const first = notes.request.load('first');
    const second = notes.request.load('second');
    await vi.waitFor(() => expect(finish.size).toBe(2));
    finish.get('second')!({ id: 'second', text: '2' });
    finish.get('first')!({ id: 'first', text: '1' });
    expect(await second).toMatchObject({ id: 'second' });
    expect(await first).toMatchObject({ id: 'first' });
  });

  it('has the view the command left by the time it resolves, without waiting for a frame', async () => {
    const { notes } = serve();
    let frames = 0;
    notes.deferPatches(() => frames++);
    await notes.request.save(NOTE);
    expect(notes.view.status.value).toBe('saved');
    expect(notes.view.saved.value).toEqual([NOTE]);
    expect(notes.hasPendingPatches).toBe(false);
  });

  it('rejects for a command the channel does not have, and for an argument or an answer that cannot cross', async () => {
    const { notes } = serve({ load: async () => ({ id: 'a', text: () => 'no' }) as unknown as Note });
    const loose = notes.request as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    await expect(loose.nonsense()).rejects.toThrow("Channel 'notes' has no command 'nonsense'");
    await expect(loose.save(() => {})).rejects.toThrow(/could not be cloned/);
    await expect(notes.request.load('a')).rejects.toThrow(/could not be cloned/);
    expect(errors).toEqual([]);
    // And the channel goes on.
    expect(await notes.request.count()).toBe(0);
  });

  it('reports a command that was only sent and failed later, which used to reach nobody', async () => {
    const { notes } = serve({
      save: async () => {
        throw new Error('The server refused it.');
      }
    });
    expect(notes.send.save(NOTE)).toBeUndefined();
    await vi.waitFor(() => expect(errors).toEqual(['The server refused it.']));
  });

  it('is a commit for `mutate` and a fetch for `resource`', async () => {
    const { notes } = serve({
      save: async note => {
        if (note.text === '') throw new Error('A note needs words.');
      },
      load: async id => (id === 'a' ? NOTE : null)
    });
    const titles = internalState<readonly string[]>([]);
    const add = mutate(
      titles,
      (list, text: string) => [...list, text],
      text => notes.request.save({ id: 'n', text })
    );
    expect(await add.run('Glaze')).toBe(true);
    const refused = add.run('');
    expect(titles.value).toEqual(['Glaze', '']);
    expect(await refused).toBe(false);
    expect(titles.value).toEqual(['Glaze']);

    const id = internalState('a');
    const note = resource(id, key => notes.request.load(key));
    await note.settled;
    expect(note.value.value).toEqual(NOTE);
    id.value = 'gone';
    await note.settled;
    expect(note.status.value).toBe('missing');
  });

  it('types a sent command as returning nothing, and a requested one as a promise of its data', () => {
    type Send = ChannelSend<NotesCommands>;
    expectTypeOf<ReturnType<Send['save']>>().toEqualTypeOf<void>();
    expectTypeOf<ReturnType<Send['load']>>().toEqualTypeOf<void>();
    // A command that returned nothing already is left exactly as it was, generics and all.
    expectTypeOf<Send['set']>().toEqualTypeOf<NotesCommands['set']>();
    type Request = ChannelReplica<object, NotesCommands>['request'];
    expectTypeOf<ReturnType<Request['load']>>().toEqualTypeOf<Promise<Note | null>>();
    expectTypeOf<ReturnType<Request['count']>>().toEqualTypeOf<Promise<number>>();
    expectTypeOf<ReturnType<Request['clear']>>().toEqualTypeOf<Promise<void>>();
    expectTypeOf<Parameters<Request['move']>>().toEqualTypeOf<[from: number, to: number]>();
  });
});

describe('a request that nobody can answer', () => {
  const stand = (commands: Partial<NotesCommands> = {}) => {
    const { port1, port2 } = new MessageChannel();
    const provided: ProvidedChannel = provide(Notes, notesStore(commands).source, port2 as unknown as ChannelPort);
    const replica = new ChannelReplica(Notes, port1 as unknown as ChannelPort);
    const errors: string[] = [];
    replica.onError(message => errors.push(message));
    return { port1, port2, provided, replica, errors };
  };

  it('is rejected when the provider stops, as is one made after', async () => {
    const { port1, provided, replica, errors } = stand({ load: () => new Promise(() => {}) });
    const load = replica.request.load('a');
    provided.dispose();
    await expect(load).rejects.toThrow(/Channel 'notes' closed/);
    await expect(replica.request.count()).rejects.toThrow(/Channel 'notes' closed/);
    // Closing a channel is not a failure of it.
    expect(errors).toEqual([]);
    port1.close();
  });

  it('is rejected when nothing serves the channel, which is reported once', async () => {
    const { port1, port2 } = new MessageChannel();
    const replica = new ChannelReplica(Notes, port1 as unknown as ChannelPort);
    const errors: string[] = [];
    replica.onError(message => errors.push(message));
    const save = replica.request.save(NOTE);
    port2.postMessage({ type: 'port:error', message: "Nothing is served under 'notes'." });
    await expect(save).rejects.toThrow("Nothing is served under 'notes'.");
    expect(errors).toEqual(["Nothing is served under 'notes'."]);
    port1.close();
  });

  it('settles nothing once the view itself is disposed', async () => {
    const { port1, port2, replica } = stand({ load: () => new Promise(() => {}) });
    const settled = vi.fn();
    replica.request.load('a').then(settled, settled);
    replica.dispose();
    port2.postMessage({ type: 'port:closed', message: 'gone' });
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(settled).not.toHaveBeenCalled();
    port1.close();
  });

  it('asks nothing extra of a provider when a command is only sent', () => {
    const posted: unknown[] = [];
    const port: ChannelPort = { postMessage: message => posted.push(message), onmessage: null };
    const replica = new ChannelReplica(Notes, port);
    replica.send.clear();
    void replica.request.move(1, 2);
    expect(posted.slice(1)).toStrictEqual([
      { type: 'channel:command', command: 'clear', payload: undefined },
      { type: 'channel:command', command: 'move', payload: 1, rest: [2], id: 1 }
    ]);
  });
});
