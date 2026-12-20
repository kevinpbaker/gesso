import { describe, expect, it, vi } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Session, sessionSource } from './RecipeSignInAuth';
import { OrdersToPack, PackingQueue, packingSource, rememberedClient, studioServer } from './RecipeSignInTokensExample';
import { juniper } from './sample';

/** A clock the spec moves, shared by the client and the server. */
function clock() {
  let at = 1_000_000;
  return { now: () => at, advance: (ms: number) => (at += ms) };
}

/**
 * The page claims a remembered refresh token signs the person in at
 * start, that a burst of requests after the token expired costs one
 * refresh, that a 401 gets one retry after a refresh, and that a
 * refresh that fails signs the person out.
 */
describe('the docs sign-in tokens example', () => {
  it('opens signed in from the remembered refresh token, and lists the queue', async () => {
    const time = clock();
    const server = studioServer({ now: time.now, lifetimeSeconds: 120 });
    const { client, started } = rememberedClient(server, time.now);
    const channels = createChannelRegistry([
      { token: Session, source: sessionSource(client) },
      { token: PackingQueue, source: packingSource(client, started) }
    ]);
    const ui = renderTest(createComponent(OrdersToPack, {}), { width: 340, height: 360, channels: channels.registry });
    await vi.waitFor(() => {
      ui.frame();
      expect(ui.textOf()).toContain(juniper.team[0].name);
      expect(ui.getAllByRole('listitem').length).toBeGreaterThan(0);
    });
    expect(server.counts.refreshes).toBe(1);
    channels.dispose();
  });

  it('shares one refresh among requests made after the token expired', async () => {
    const time = clock();
    const server = studioServer({ now: time.now, lifetimeSeconds: 120 });
    const { client, started } = rememberedClient(server, time.now);
    await started;
    time.advance(121_000);
    const answers = await Promise.all(
      [1, 2, 3].map(() => client.authorizedFetch('https://api.juniper.example.com/orders'))
    );
    expect(answers.map(answer => answer.status)).toEqual([200, 200, 200]);
    expect(server.counts.refreshes).toBe(2);
  });

  it('retries once after a 401, with a token refreshed for it', async () => {
    const time = clock();
    let serverAhead = 0;
    // The device's clock is behind the server's: the server sees the token expire first.
    const server = studioServer({ now: () => time.now() + serverAhead, lifetimeSeconds: 120 });
    const { client, started } = rememberedClient(server, time.now);
    await started;
    serverAhead = 200_000;
    const answer = await client.authorizedFetch('https://api.juniper.example.com/orders');
    expect(answer.status).toBe(200);
    expect(server.counts.rejected).toBe(1);
    expect(server.counts.refreshes).toBe(2);
  });

  it('signs out, and forgets the refresh token, when a refresh is refused', async () => {
    const time = clock();
    const server = studioServer({ now: time.now, lifetimeSeconds: 120 });
    const { client, started, storage } = rememberedClient(server, time.now);
    await started;
    server.revokeAll();
    time.advance(121_000);
    await client.authorizedFetch('https://api.juniper.example.com/orders');
    expect(client.status.value).not.toBe('signedIn');
    expect(client.user.value).toBeNull();
    expect((await storage.read('auth:refresh')).value).toBeNull();
  });
});
