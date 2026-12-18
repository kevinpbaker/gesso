import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent, type IslandUpdate, type NativeInputIslandProps } from 'gesso-framework';
import { mountRuntime } from 'gesso-framework/testing';
import { Column, type UiNode } from 'gesso-core';
import { renderTest } from 'gesso-testing';

import { NativeInput } from './NativeInput';

/**
 * The render worker's half of a native field: the props its element is
 * sent, and what it does with what the element says. The shell is the
 * list of island updates the runtime produced.
 */
function mountField(props: Parameters<typeof createComponent<typeof NativeInput>>[1]) {
  const updates: IslandUpdate[] = [];
  const mounted = mountRuntime(Column({ width: 400 }, createComponent(NativeInput, props)), {
    onCreate: runtime => runtime.onIslands(update => updates.push(update))
  });
  mounted.frame(0);
  const mount = updates[0]!.mounts![0]!;
  const latest = (): NativeInputIslandProps =>
    (updates.flatMap(update => update.props ?? []).at(-1)?.props ?? mount.props) as NativeInputIslandProps;
  return { ...mounted, updates, id: mount.id, first: mount.props as NativeInputIslandProps, latest };
}

describe('NativeInput', () => {
  it('sends its element the attributes a password manager reads, in the font the canvas draws in', () => {
    const { first, updates } = mountField({
      form: 'sign-in',
      name: 'password',
      type: 'password',
      autocomplete: 'current-password',
      label: 'Password'
    });
    expect(updates[0]!.mounts![0]!.standIn).toBe('unfocused');
    expect(first).toMatchObject({
      type: 'password',
      form: 'sign-in',
      name: 'password',
      autocomplete: 'current-password',
      label: 'Password',
      value: '',
      paddingLeft: 8
    });
    expect(first.fontSize).toBeGreaterThan(0);
    expect(first.color).toMatch(/^rgba\(/);
  });

  it('does not send its own typing back as a value to write, and sends a value the application set', () => {
    const value = new BehaviorSubject('');
    const { runtime, frame, id, first, latest } = mountField({
      value,
      onChange: (next: string) => value.next(next)
    });
    runtime.applyIslandMessage({
      type: 'islandEvent',
      id,
      event: { type: 'input', value: 'a', autofilled: false },
      seq: 1
    });
    runtime.applyIslandMessage({
      type: 'islandEvent',
      id,
      event: { type: 'input', value: 'ab', autofilled: false },
      seq: 2
    });
    frame();
    // The echo carries the value, at the version the element already has:
    // it writes nothing, whatever order the echoes arrive in.
    expect(latest()).toMatchObject({ value: 'ab', valueVersion: first.valueVersion });
    value.next('');
    frame();
    expect(latest().value).toBe('');
    expect(latest().valueVersion).toBeGreaterThan(first.valueVersion);
  });

  it('calls onSubmit for Enter in a field with no form, and for its form submitted from the page', () => {
    let submitted = 0;
    const { runtime, id } = mountField({ onSubmit: () => (submitted += 1) });
    runtime.applyIslandMessage({ type: 'islandEvent', id, event: { type: 'submit' }, seq: 1 });
    runtime.applyIslandMessage({ type: 'islandSubmit', form: 'sign-in', id });
    expect(submitted).toBe(2);
  });
});

describe('NativeInput, drawn from its inputs', () => {
  it('draws and sends what its inputs say, each field its own, through random changes', () => {
    const random = randomFrom(3);
    const pick = (limit: number): number => Math.floor(random() * limit);
    const fields = ['one', 'two'].map(field => ({
      value: new BehaviorSubject(''),
      placeholder: new BehaviorSubject('Type'),
      type: new BehaviorSubject<'text' | 'password'>('text'),
      disabled: new BehaviorSubject(false),
      readOnly: new BehaviorSubject(false),
      required: new BehaviorSubject(false),
      error: new BehaviorSubject(''),
      name: new BehaviorSubject(field),
      autocomplete: new BehaviorSubject(''),
      maxLength: new BehaviorSubject(-1),
      spellCheck: new BehaviorSubject(false)
    }));
    const updates: IslandUpdate[] = [];
    const ui = renderTest(
      Column({ width: 400 }, ...fields.map(cells => createComponent(NativeInput, { label: 'Field', ...cells }))),
      { width: 400, height: 300, onCreate: runtime => runtime.onIslands(update => updates.push(update)) }
    );
    const ids = updates[0]!.mounts!.map(mount => mount.id);
    const sent = (id: string): NativeInputIslandProps =>
      (updates.flatMap(update => update.props ?? []).findLast(each => each.id === id)?.props ??
        updates[0]!.mounts!.find(mount => mount.id === id)!.props) as NativeInputIslandProps;

    for (let step = 0; step < 300; step++) {
      const cells = fields[pick(2)]!;
      const kind = pick(10);
      if (kind === 0) {
        cells.value.next(['', 'ab', 'abc'][pick(3)]!);
      } else if (kind === 1) {
        cells.placeholder.next(['Type', ''][pick(2)]!);
      } else if (kind === 2) {
        cells.type.next(pick(2) === 0 ? 'password' : 'text');
      } else if (kind === 3) {
        cells.disabled.next(!cells.disabled.value);
      } else if (kind === 4) {
        cells.readOnly.next(!cells.readOnly.value);
      } else if (kind === 5) {
        cells.required.next(!cells.required.value);
      } else if (kind === 6) {
        cells.error.next(pick(2) === 0 ? '' : 'Wrong');
      } else if (kind === 7) {
        cells.name.next(['one', 'two', ''][pick(3)]!);
      } else if (kind === 8) {
        cells.autocomplete.next(['', 'email'][pick(2)]!);
      } else {
        cells.maxLength.next(pick(3) - 1);
        cells.spellCheck.next(pick(2) === 0);
      }
      ui.frame();

      ui.getAllByRole('textbox').forEach((field: UiNode, index) => {
        const cells = fields[index]!;
        const text = cells.value.value;
        const bad = cells.error.value.length > 0;
        expect(
          [
            field.properties.get('states'),
            field.properties.get('borderColor'),
            standIn(field).properties.get('text'),
            standIn(field).properties.get('color')
          ],
          `step ${step}, field ${index}`
        ).toEqual([
          [
            ...(bad ? ['invalid'] : []),
            ...(cells.required.value ? ['required'] : []),
            ...(cells.readOnly.value ? ['readonly'] : [])
          ],
          bad ? 'danger' : 'controlBorder',
          text.length === 0
            ? cells.placeholder.value
            : cells.type.value === 'password'
              ? '•'.repeat(text.length)
              : text,
          text.length === 0 ? 'textMuted' : cells.disabled.value ? 'controlForegroundDisabled' : 'controlForeground'
        ]);
        const props = sent(ids[index]!);
        const attributes: Record<string, unknown> = {};
        for (const key of ['name', 'autocomplete', 'maxLength'] as const) {
          if (key in props) {
            attributes[key] = props[key];
          }
        }
        expect(
          [
            props.value,
            props.type,
            props.placeholder,
            props.disabled,
            props.readOnly,
            props.required,
            props.spellCheck,
            attributes
          ],
          `step ${step}, field ${index} sent`
        ).toEqual([
          text,
          cells.type.value,
          cells.placeholder.value,
          cells.disabled.value,
          cells.readOnly.value,
          cells.required.value,
          cells.spellCheck.value,
          {
            ...(cells.name.value === '' ? {} : { name: cells.name.value }),
            ...(cells.autocomplete.value === '' ? {} : { autocomplete: cells.autocomplete.value }),
            ...(cells.maxLength.value < 0 ? {} : { maxLength: cells.maxLength.value })
          }
        ]);
      });
    }
  });

  it('hides its stand-in while the element shows, and draws it again when focus leaves', () => {
    const updates: IslandUpdate[] = [];
    const ui = renderTest(Column({ width: 400 }, createComponent(NativeInput, { label: 'Name' })), {
      width: 400,
      height: 200,
      onCreate: runtime => runtime.onIslands(update => updates.push(update))
    });
    const field = ui.getByRole('textbox');
    const opacity = (): unknown => standIn(field).properties.get('opacity');
    expect(opacity()).toBe(1);
    ui.runtime.applyIslandMessage({ type: 'islandFocus', id: updates[0]!.mounts![0]!.id });
    for (let frame = 0; frame < 8; frame++) {
      ui.frame();
    }
    expect(opacity()).toBe(0);
    ui.fireEvent.blur();
    for (let frame = 0; frame < 8; frame++) {
      ui.frame();
    }
    expect(opacity()).toBe(1);
  });
});

/** The text the canvas draws for a field whenever its element is hidden. */
function standIn(field: UiNode): UiNode {
  const found = [field];
  for (let index = 0; index < found.length; index++) {
    const node = found[index]!;
    if (node.type === 'text') {
      return node;
    }
    for (let child = node.firstChild; child; child = child.nextSibling) {
      found.push(child);
    }
  }
  throw new Error('a field with no stand-in');
}

function randomFrom(seed: number): () => number {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
