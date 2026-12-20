import { describe, expect, it } from 'vitest';

import { createComponent, type IslandMount, type IslandUpdate, type NativeInputIslandProps } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SignInIslands } from './IslandsExample';

/** Mounts the example and keeps every island update it sends its shell. */
function mount() {
  const updates: IslandUpdate[] = [];
  const ui = renderTest(createComponent(SignInIslands, {}), {
    width: 400,
    height: 360,
    onCreate: runtime => runtime.onIslands(update => updates.push(update))
  });
  /** The islands mounted now, replaying mounts and unmounts in order. */
  const live = () => {
    const now = new Map<string, IslandMount>();
    for (const update of updates) {
      update.unmounts?.forEach(id => now.delete(id));
      update.mounts?.forEach(each => now.set(each.id, each));
    }
    return [...now.values()];
  };
  const field = (name: string) => live().find(each => (each.props as NativeInputIslandProps).name === name)!;
  let seq = 0;
  /** What the shell sends when someone types into a field's element. */
  const type = (name: string, value: string) => {
    ui.runtime.applyIslandMessage({
      type: 'islandEvent',
      id: field(name).id,
      event: { type: 'input', value, autofilled: false },
      seq: ++seq
    });
    ui.frame();
  };
  const submits = () => updates.flatMap(update => update.submits ?? []);
  return { ...ui, live, field, type, submits };
}

/**
 * The DOM islands page says the two fields are native inputs in one
 * form, that a canvas button submits that form, and that the form goes
 * away after a sign-in. Each is a test.
 */
describe('the docs DOM islands example', () => {
  it('asks the shell for two native fields in one sign-in form', () => {
    const ui = mount();
    expect(ui.live().map(each => each.props as NativeInputIslandProps)).toMatchObject([
      { form: 'sign-in', name: 'email', type: 'email', autocomplete: 'username' },
      { form: 'sign-in', name: 'password', type: 'password', autocomplete: 'current-password' }
    ]);
    expect(ui.live().every(each => each.standIn === 'unfocused')).toBe(true);
  });

  it('does nothing on Sign in while a field is empty', () => {
    const ui = mount();
    ui.type('email', 'pat@example.com');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign in' }));
    ui.frame();
    expect(ui.submits()).toEqual([]);
    expect(ui.live()).toHaveLength(2);
  });

  it('submits the page form from the canvas button, then removes the form', () => {
    const ui = mount();
    ui.type('email', 'pat@example.com');
    ui.type('password', 'sample-only');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign in' }));
    ui.frame();
    expect(ui.submits()).toEqual(['sign-in']);
    expect(ui.live()).toHaveLength(0);
    expect(ui.getByText('Signed in as pat@example.com')).toBeDefined();
  });

  it('signs in on Enter in a field, which the page form reports', () => {
    const ui = mount();
    ui.type('email', 'pat@example.com');
    ui.type('password', 'sample-only');
    ui.runtime.applyIslandMessage({ type: 'islandSubmit', form: 'sign-in', id: ui.field('password').id });
    ui.frame();
    expect(ui.getByText('Signed in as pat@example.com')).toBeDefined();
  });

  it('brings the form back, empty of its password, on Sign out', () => {
    const ui = mount();
    ui.type('email', 'pat@example.com');
    ui.type('password', 'sample-only');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign in' }));
    ui.frame();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sign out' }));
    ui.frame();
    expect((ui.field('email').props as NativeInputIslandProps).value).toBe('pat@example.com');
    expect((ui.field('password').props as NativeInputIslandProps).value).toBe('');
  });
});
