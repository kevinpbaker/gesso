import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { Column } from 'gesso-core';
import { createComponent, defineChannel, describeChannel, serve } from 'gesso-framework';
import { remoteSurface, resultText, serveApplicationAgent, type UiHost } from 'gesso-framework/agent';
import { renderTest } from 'gesso-testing';

import { agentConfirmDialog } from './AgentConfirmDialog';
import { Button } from './Button';

const Notes = defineChannel('notes', { view: { count: 2 }, commands: {} as { clear(): void } });
describeChannel(Notes, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: {
    clear: {
      parameters: [],
      confirm: true,
      question: 'Clear every note?',
      input: { type: 'object', properties: {}, additionalProperties: false }
    }
  }
});

const open: MessagePort[] = [];
afterEach(() => open.splice(0).forEach(port => port.close()));

/** An application whose `clear` asks the person, with two agents connected to it. */
function application() {
  const count = new BehaviorSubject(2);
  const other = new BehaviorSubject(0);
  const ui = renderTest(
    Column(
      { width: 800, height: 600 },
      createComponent(Button, { label: 'Other', onClick: () => other.next(other.value + 1) })
    ),
    { width: 800, height: 600 }
  );
  const runtime = ui.runtime;
  const host: UiHost = {
    semanticsTree: () => runtime.semanticsTree(),
    focusedNodeId: () => runtime.focusedNodeId(),
    applySemanticsAction: action => runtime.applySemanticsAction(action),
    key: (key, modifiers) => {
      runtime.input.keyboard.keyDown(key, modifiers);
      runtime.input.keyboard.keyUp(key, modifiers);
    },
    flush: () => void ui.frame(),
    agentConfirmAt: id => runtime.agentConfirmAt(id),
    modalBound: id => runtime.modalBound(id),
    within: (id, ancestor) => runtime.within(id, ancestor),
    agentContext: () => ({
      hidden: false,
      inject: service => runtime.services.get(service),
      environment: runtime.contentNode() ?? null
    })
  };
  const questions = { open: 0 };
  const ask = agentConfirmDialog();
  const agent = () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    serveApplicationAgent(pair.port2, {
      channels: () => [serve(Notes, { view: { count }, commands: { clear: () => count.next(0) } })],
      workers: () => [],
      questions,
      confirm: () => ask,
      ui: () => host
    });
    const surface = remoteSurface(pair.port1);
    return async (name: string, args: Record<string, unknown> = {}) => resultText(await surface.call(name, args));
  };
  const dialogs = () => [...runtime.semanticsTree().values()].filter(record => record.role === 'dialog').length;
  /** Waits for as many questions to be on the screen. */
  const asked = (questions = 1) => expect.poll(() => (ui.frame(), dialogs())).toBe(questions);
  return { ui, count, other, asked, first: agent(), second: agent() };
}

describe('the dialog that asks about an agent’s command', () => {
  it('is answered by no tool of any agent connected', async () => {
    const { ui, count, other, asked, first, second } = application();
    const pending = first('notes_clear');
    await asked();
    const outline = await second('ui_snapshot');
    const ref = /button "Allow" \[(e\d+)\]/.exec(outline)![1];
    for (const agent of [first, second]) {
      for (const [name, args] of [
        ['ui_press', { ref }],
        ['ui_press', { role: 'button', name: 'Allow' }],
        ['ui_press', { role: 'button', name: 'Cancel' }],
        ['ui_focus', { ref }],
        ['ui_type', { ref, text: ' ' }],
        ['ui_key', { key: 'Tab' }],
        ['ui_key', { key: 'Enter' }],
        ['ui_key', { key: ' ' }],
        ['ui_key', { key: 'Escape' }]
      ] as const) {
        expect(await agent(name, args)).toContain('only the person can answer');
      }
    }
    expect(ui.queryByRole('dialog')).not.toBeNull();
    expect(count.value).toBe(2);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Cancel' }));
    expect(await pending).toContain('The person declined');
    expect(count.value).toBe(2);

    // Answered, the screen takes actions again.
    await second('ui_press', { role: 'button', name: 'Other' });
    expect(other.value).toBe(1);
  });

  it('stays closed to agents until the last of several questions is answered', async () => {
    const { ui, count, asked, first, second } = application();
    const pending = [first('notes_clear'), second('notes_clear')];
    await asked(2);
    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    await Promise.race(pending);
    expect(await first('ui_press', { role: 'button', name: 'Allow' })).toContain('only the person can answer');
    expect(count.value).toBe(2);
    ui.frame();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Allow' }));
    await Promise.all(pending);
    expect(count.value).toBe(0);
  });

  it.each([
    [
      'a click',
      (ui: ReturnType<typeof application>['ui']) => ui.fireEvent.click(ui.getByRole('button', { name: 'Allow' }))
    ],
    [
      'the keyboard',
      (ui: ReturnType<typeof application>['ui']) => {
        ui.runtime.input.keyboard.keyDown('Tab', { shift: false, ctrl: false, alt: false, meta: false });
        ui.runtime.input.keyboard.keyDown('Enter', { shift: false, ctrl: false, alt: false, meta: false });
        ui.runtime.input.keyboard.keyUp('Enter', { shift: false, ctrl: false, alt: false, meta: false });
      }
    ],
    [
      'a screen reader',
      (ui: ReturnType<typeof application>['ui']) => {
        const allow = [...ui.runtime.semanticsTree().values()].find(record => record.label === 'Allow')!;
        ui.runtime.applySemanticsAction({ id: allow.id, action: 'click' });
      }
    ]
  ])('takes the person’s answer from %s', async (_how, answer) => {
    const { ui, count, asked, first } = application();
    const pending = first('notes_clear');
    await asked();
    answer(ui);
    await pending;
    expect(count.value).toBe(0);
  });
});
