import { describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { agentSurface } from 'gesso-framework/agent';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { STUDIO_LEAD, Support, SupportInbox, supportSource } from './AgentInboxExample';
import { juniper } from './sample';

/** The inbox, with its channel and its agent surface over one source. */
function mount(): { ui: Rendered; dispose: () => void } {
  const support = { token: Support, source: supportSource() };
  const surface = agentSurface([support]);
  const channels = createChannelRegistry([support]);
  const ui = renderTest(createComponent(SupportInbox, { agent: { surface } }), {
    width: 480,
    height: 420,
    channels: channels.registry
  });
  return { ui, dispose: () => channels.dispose() };
}

/** Waits real time, drawing frames, so the agent's settle waits and the toast's quiet time can pass. */
async function wait(ui: Rendered, ms: number): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 25));
    ui.frame();
  }
}

/** How many nodes show this text, zero included. */
function count(ui: Rendered, text: string): number {
  try {
    return ui.getAllByText(text).length;
  } catch {
    return 0;
  }
}

const CLASS_QUESTIONS = juniper.conversations.slice(0, 6).filter(conversation => conversation.tags.includes('Classes'));

describe('the docs agent inbox example', () => {
  it('assigns each class question through the channel’s tools and says so in one toast', async () => {
    const { ui, dispose } = mount();
    await wait(ui, 50);
    expect(count(ui, STUDIO_LEAD.name)).toBe(0);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Give class questions to the studio lead' }));
    await wait(ui, 2000);

    // The commands reached the handler a click would, and the view the screen draws.
    expect(CLASS_QUESTIONS.length).toBeGreaterThan(0);
    expect(count(ui, STUDIO_LEAD.name)).toBe(CLASS_QUESTIONS.length);
    // The activity service recorded the burst, and the toast says it in one sentence.
    expect(
      ui.getByText(`Studio assistant made ${CLASS_QUESTIONS.length} changes: assign ×${CLASS_QUESTIONS.length}.`)
    ).toBeDefined();
    dispose();
  }, 10_000);
});
