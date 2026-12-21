import { describe, expect, it, vi } from 'vitest';

import type { ShowMessageBox } from './agent';
import {
  keepUpToDate,
  macSignedBySameTeam,
  messageBoxRestart,
  signingTeam,
  type DesktopUpdater,
  type KeepUpToDateOptions
} from './updates';

/** Electrobun's Updater, faked: one release newer than this build waits on the channel unless told otherwise. */
function fakeUpdater(
  options: { channel?: string; baseUrl?: string; available?: boolean; checkError?: string; ready?: boolean } = {}
) {
  const calls: string[] = [];
  const updater: DesktopUpdater = {
    getLocalInfo: async () => {
      calls.push('local');
      return {
        version: '1.0.0',
        channel: options.channel ?? 'stable',
        baseUrl: 'baseUrl' in options ? options.baseUrl : 'https://releases.example.com/app'
      };
    },
    checkForUpdate: async () => {
      calls.push('check');
      return {
        updateAvailable: options.available ?? true,
        version: '1.1.0',
        ...(options.checkError ? { error: options.checkError } : {})
      };
    },
    downloadUpdate: async () => {
      calls.push('download');
    },
    updateInfo: () => ({ version: '1.1.0', updateReady: options.ready ?? true }),
    applyUpdate: async () => {
      calls.push('apply');
    }
  };
  return { updater, calls };
}

/** Timers that run only when told to. */
function manualTimers() {
  const pending: { run: () => void; ms: number }[] = [];
  return {
    pending,
    timers: {
      set: (run: () => void, ms: number) => {
        const entry = { run, ms };
        pending.push(entry);
        return entry;
      },
      clear: (handle: unknown) => {
        const i = pending.indexOf(handle as (typeof pending)[number]);
        if (i >= 0) pending.splice(i, 1);
      }
    } satisfies KeepUpToDateOptions['timers'],
    async fire() {
      const next = pending.shift();
      next?.run();
      // Let the check it started settle, and the next one be scheduled.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  };
}

describe('keepUpToDate', () => {
  it('downloads before asking, and restarts on a yes', async () => {
    const { updater, calls } = fakeUpdater();
    const ask = vi.fn(async () => {
      calls.push('ask');
      return true;
    });
    const { timers } = manualTimers();
    const keeper = keepUpToDate(updater, { ask, timers });
    expect(await keeper.checkNow()).toBe('applying');
    expect(calls).toEqual(['local', 'check', 'download', 'ask', 'apply']);
    expect(ask).toHaveBeenCalledWith({ current: '1.0.0', next: '1.1.0', channel: 'stable' });
  });

  it('does not touch the network in a dev build or one with no release.baseUrl', async () => {
    for (const build of [{ channel: 'dev' }, { baseUrl: '' }, { baseUrl: undefined }]) {
      const { updater, calls } = fakeUpdater(build);
      const keeper = keepUpToDate(updater, { ask: async () => true, timers: manualTimers().timers });
      expect(await keeper.checkNow()).toBe('disabled');
      expect(calls).toEqual(['local']);
    }
  });

  it('is current when there is nothing newer, and asks nobody', async () => {
    const { updater, calls } = fakeUpdater({ available: false });
    const ask = vi.fn(async () => true);
    const keeper = keepUpToDate(updater, { ask, timers: manualTimers().timers });
    expect(await keeper.checkNow()).toBe('current');
    expect(calls).toEqual(['local', 'check']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('does not ask about, or download again, a release the person said later to', async () => {
    const { updater, calls } = fakeUpdater();
    const ask = vi.fn(async () => false);
    const keeper = keepUpToDate(updater, { ask, timers: manualTimers().timers });
    expect(await keeper.checkNow()).toBe('declined');
    calls.length = 0;
    expect(await keeper.checkNow()).toBe('declined');
    expect(calls).toEqual(['local', 'check']);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('refuses a release verify turns down, without asking, and does not fetch it again', async () => {
    const { updater, calls } = fakeUpdater();
    const ask = vi.fn(async () => true);
    const verify = vi.fn(async () => false);
    const keeper = keepUpToDate(updater, { ask, verify, timers: manualTimers().timers });
    expect(await keeper.checkNow()).toBe('refused');
    expect(verify).toHaveBeenCalledWith({ current: '1.0.0', next: '1.1.0', channel: 'stable' });
    calls.length = 0;
    expect(await keeper.checkNow()).toBe('refused');
    expect(calls).toEqual(['local', 'check']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('counts a verify that throws as a refusal, and says why', async () => {
    const { updater, calls } = fakeUpdater();
    const errors: unknown[] = [];
    const keeper = keepUpToDate(updater, {
      ask: async () => true,
      verify: async () => {
        throw new Error('codesign missing');
      },
      onError: e => errors.push(e),
      timers: manualTimers().timers
    });
    expect(await keeper.checkNow()).toBe('refused');
    expect(calls).not.toContain('apply');
    expect(String(errors[0])).toContain('codesign missing');
  });

  it('asks once verify accepts', async () => {
    const { updater, calls } = fakeUpdater();
    const keeper = keepUpToDate(updater, {
      ask: async () => true,
      verify: async () => true,
      timers: manualTimers().timers
    });
    expect(await keeper.checkNow()).toBe('applying');
    expect(calls).toContain('apply');
  });

  it('reports a failure to onError and comes back failed, without throwing', async () => {
    const errors: unknown[] = [];
    for (const build of [{ checkError: 'offline' }, { ready: false }]) {
      const { updater, calls } = fakeUpdater(build);
      const keeper = keepUpToDate(updater, {
        ask: async () => true,
        onError: e => errors.push(e),
        timers: manualTimers().timers
      });
      expect(await keeper.checkNow()).toBe('failed');
      expect(calls).not.toContain('apply');
    }
    expect(errors).toHaveLength(2);
    expect(String(errors[0])).toContain('offline');
  });

  it('does not start a second check while one is running', async () => {
    const { updater } = fakeUpdater();
    let answer!: (yes: boolean) => void;
    const keeper = keepUpToDate(updater, {
      ask: () => new Promise<boolean>(resolve => (answer = resolve)),
      timers: manualTimers().timers
    });
    const first = keeper.checkNow();
    expect(await keeper.checkNow()).toBe('busy');
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer(false);
    expect(await first).toBe('declined');
  });

  it('looks first after a short wait, then on the interval, and stops when told', async () => {
    const { updater } = fakeUpdater({ available: false });
    const clock = manualTimers();
    const keeper = keepUpToDate(updater, { ask: async () => true, timers: clock.timers, firstAfter: 5, every: 1000 });
    expect(clock.pending.map(p => p.ms)).toEqual([5]);
    await clock.fire();
    expect(clock.pending.map(p => p.ms)).toEqual([1000]);
    keeper.stop();
    expect(clock.pending).toEqual([]);
  });

  it('stops looking in a dev build after the first look', async () => {
    const { updater } = fakeUpdater({ channel: 'dev' });
    const clock = manualTimers();
    keepUpToDate(updater, { ask: async () => true, timers: clock.timers });
    await clock.fire();
    expect(clock.pending).toEqual([]);
  });
});

describe('messageBoxRestart', () => {
  it('puts Later first, so Enter, Escape and closing the dialog do not restart', async () => {
    const shown: Parameters<ShowMessageBox>[0][] = [];
    const answer =
      (response: number): ShowMessageBox =>
      async options => {
        shown.push(options);
        return { response };
      };
    const update = { current: '1.0.0', next: '1.1.0', channel: 'stable' };
    expect(await messageBoxRestart(answer(0), 'Notes')(update)).toBe(false);
    expect(await messageBoxRestart(answer(1), 'Notes')(update)).toBe(true);
    expect(shown[0]).toMatchObject({ buttons: ['Later', 'Restart now'], defaultId: 0, cancelId: 0 });
    expect(shown[0]!.message).toContain('1.1.0');
    expect(shown[0]!.message).toContain('1.0.0');
  });
});

describe('a Mac update signed by the same team', () => {
  it('reads the team from codesign -dv, and none from an unsigned or ad hoc app', () => {
    expect(signingTeam('Executable=/A.app\nTeamIdentifier=ABCDE12345\nSealed Resources version=2')).toBe('ABCDE12345');
    expect(signingTeam('Signature=adhoc\nTeamIdentifier=not set')).toBeNull();
    expect(signingTeam('code object is not signed at all')).toBeNull();
  });

  it('holds a signed app to its own team, and lets an unsigned one take what it is given', () => {
    expect(macSignedBySameTeam('T1', { valid: true, team: 'T1' })).toBe(true);
    expect(macSignedBySameTeam('T1', { valid: true, team: 'T2' })).toBe(false);
    expect(macSignedBySameTeam('T1', { valid: false, team: 'T1' })).toBe(false);
    expect(macSignedBySameTeam('T1', { valid: true, team: null })).toBe(false);
    expect(macSignedBySameTeam(null, { valid: false, team: null })).toBe(true);
  });
});
