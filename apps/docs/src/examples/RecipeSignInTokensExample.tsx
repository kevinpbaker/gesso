import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, Show, type ComponentContext, type Inputs } from 'gesso-framework';
import { defineChannel, internalState, MemoryStorage } from 'gesso-framework/worker';

import { OAuthClient, REFRESH, Session } from './RecipeSignInAuth';
import { findCustomer, juniper } from './sample';

/** One paid order waiting in the shipping queue. */
export interface PackRow {
  readonly id: string;
  readonly customer: string;
  readonly items: number;
}

const API = 'https://api.juniper.example.com';
const TOKEN_URL = 'https://id.example.com/token';

/** The orders to pack: what the studio's API answers, and only to a live token. */
export const PackingQueue = defineChannel('docs-packing-queue', {
  view: { orders: null as readonly PackRow[] | null, error: null as string | null },
  commands: {} as {
    /** Asks the API for the queue again. */
    reload(): void;
  }
});

// #region api
/**
 * The packing queue, served from the application worker. Every request
 * goes through `authorizedFetch`, so the screen never holds a token, and
 * a token that expired between two presses of Refresh is renewed first.
 */
export function packingSource(client: OAuthClient, started: Promise<void>) {
  const orders = internalState<readonly PackRow[] | null>(null);
  const error = internalState<string | null>(null);
  const reload = async (): Promise<void> => {
    const response = await client.authorizedFetch(`${API}/orders?status=Paid`);
    if (!response.ok) {
      error.value = 'The queue could not be loaded. Sign in again.';
      return;
    }
    orders.value = (await response.json()) as PackRow[];
    error.value = null;
  };
  void started.then(reload);
  return { view: { orders, error }, commands: { reload: () => void reload() } };
}
// #endregion api

/**
 * The studio's identity provider and API, in memory. Access tokens last
 * `lifetimeSeconds`; each refresh token is used once and replaced; the
 * API answers 401 to a token that is unknown or expired.
 */
export function studioServer(options: { now: () => number; lifetimeSeconds: number }) {
  const access = new Map<string, number>();
  const refresh = new Set(['remembered-1']);
  let issued = 0;
  const counts = { refreshes: 0, rejected: 0 };
  const queue: PackRow[] = juniper.orders
    .filter(order => order.status === 'Paid')
    .slice(0, 4)
    .map(order => ({
      id: order.id,
      customer: findCustomer(order.customerId)?.name ?? '',
      items: order.lines.reduce((sum, line) => sum + line.quantity, 0)
    }));

  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === TOKEN_URL) {
      const body = new URLSearchParams(String(init?.body));
      const used = body.get('refresh_token') ?? '';
      if (body.get('grant_type') !== 'refresh_token' || !refresh.delete(used)) {
        return new Response('invalid_grant', { status: 400 });
      }
      counts.refreshes++;
      issued++;
      access.set(`access-${issued}`, options.now() + options.lifetimeSeconds * 1000);
      refresh.add(`refresh-${issued}`);
      return Response.json({
        access_token: `access-${issued}`,
        refresh_token: `refresh-${issued}`,
        expires_in: options.lifetimeSeconds
      });
    }
    const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? '';
    const expiresAt = access.get(token);
    if (expiresAt === undefined || options.now() >= expiresAt) {
      counts.rejected++;
      return new Response('expired', { status: 401 });
    }
    return Response.json(queue);
  }) as typeof globalThis.fetch;

  /** Ends every session at the provider, as an admin who signs the person out everywhere does. */
  const revokeAll = (): void => {
    access.clear();
    refresh.clear();
  };

  return { fetch, counts, revokeAll, remembered: 'remembered-1' };
}

/**
 * The client as an app that remembers the person builds it: the refresh
 * token from the last visit is in its storage, so it starts signed in.
 */
export function rememberedClient(server: ReturnType<typeof studioServer>, now: () => number) {
  const storage = new MemoryStorage();
  const owner = juniper.team[0];
  const client = new OAuthClient({
    authorizeUrl: 'https://id.example.com/authorize',
    tokenUrl: TOKEN_URL,
    clientId: 'juniper-studio-admin',
    popupRedirectUri: 'https://admin.juniper.example.com/auth/popup.html',
    pageRedirectUri: 'https://admin.juniper.example.com/auth/callback',
    scope: 'openid profile email',
    storage,
    remember: true,
    profile: async () => ({ name: owner.name, email: owner.email }),
    fetch: server.fetch,
    now
  });
  const started = storage.write(REFRESH, server.remembered).then(() => client.start());
  return { client, started, storage };
}

/** The shipping screen of the studio admin: who is signed in, and the paid orders to pack. */
export function OrdersToPack(_inputs: Inputs<object>, ctx: ComponentContext): UiChild {
  const session = ctx.channel(Session);
  const queue = ctx.channel(PackingQueue);
  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center">
        <column gap={2} flexGrow={1}>
          <text text="Orders to pack" textStyle="title" />
          <text
            text={computed(() => (session.view.user.value === null ? 'Signing in…' : session.view.user.value.name))}
            textStyle="bodySmall"
            color="textMuted"
          />
        </column>
        <Button label="Refresh" variant="outlined" onClick={() => queue.send.reload()} />
      </row>
      <Show when={queue.view.error}>
        {() => <text text={computed(() => queue.view.error.value ?? undefined)} textStyle="bodySmall" color="danger" />}
      </Show>
      <Each of={computed(() => queue.view.orders.value ?? [])} by="id">
        {order => (
          <row gap={12} y="center" role="listitem">
            <text text={order.id} textStyle="label" width={56} />
            <text text={order.customer} textStyle="body" flexGrow={1} maxLines={1} />
            <text text={`${order.items} items`} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </column>
  );
}
