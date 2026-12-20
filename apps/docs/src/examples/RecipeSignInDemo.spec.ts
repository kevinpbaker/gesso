import { describe, expect, it, vi } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { listenForPopup, Session, sessionSource } from './RecipeSignInAuth';
import { DEMO_CHANNEL, demoClient, demoProvider, DemoSignInButton } from './RecipeSignInDemo';
import { AccountPanel } from './RecipeSignInExample';
import { juniper } from './sample';

/** The live example as its worker builds it: the real client, a provider in memory, and the recipe's panel. */
async function liveExample() {
  const provider = demoProvider();
  const client = demoClient(provider);
  const stopListening = listenForPopup(client, new BroadcastChannel(DEMO_CHANNEL));
  await client.start();
  const channels = createChannelRegistry([{ token: Session, source: sessionSource(client) }]);
  const signIn = createComponent(DemoSignInButton, { approve: provider.approve });
  const ui = renderTest(createComponent(AccountPanel, { signIn }), {
    width: 340,
    height: 280,
    channels: channels.registry
  });
  return {
    ui,
    client,
    dispose: () => {
      stopListening();
      channels.dispose();
    }
  };
}

/**
 * What the page claims of its live example: Sign in opens the provider's
 * step, Continue sends the code back on a BroadcastChannel, the client
 * checks the state and trades the code and the PKCE verifier for tokens,
 * and the panel shows who signed in, never a token.
 */
describe('the sign-in recipe’s live example', () => {
  it('signs in through the stand-in popup with the real client', async () => {
    const { ui, client, dispose } = await liveExample();
    const owner = juniper.team[0];

    await vi.waitFor(() => {
      ui.frame();
      expect(ui.getByRole('button', { name: 'Sign in' })).toHaveSemantics({ disabled: false });
    });
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign in' }));
    ui.frame();
    expect(ui.getByRole('dialog')).toHaveSemantics({ name: 'Sign in to Juniper studio admin' });

    ui.fireEvent.click(ui.getByRole('button', { name: 'Continue' }));
    await vi.waitFor(() => {
      ui.frame();
      expect(ui.textOf()).toContain(owner.name);
    });
    expect(client.status.value).toBe('signedIn');
    expect(ui.textOf()).toContain(owner.email);
    expect(ui.textOf().join(' ')).not.toContain('access-');

    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign out' }));
    await vi.waitFor(() => {
      ui.frame();
      expect(ui.getByRole('button', { name: 'Sign in' })).toHaveSemantics({ disabled: false });
    });
    dispose();
  });

  it('closes the stand-in popup on Cancel and stays signed out', async () => {
    const { ui, client, dispose } = await liveExample();

    await vi.waitFor(() => {
      ui.frame();
      expect(ui.getByRole('button', { name: 'Sign in' })).toHaveSemantics({ disabled: false });
    });
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign in' }));
    ui.frame();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() => {
      ui.frame();
      expect(ui.queryByRole('dialog')).toBeNull();
    });
    expect(client.status.value).toBe('signedOut');
    dispose();
  });
});
