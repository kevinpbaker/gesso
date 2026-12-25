import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import {
  Box,
  Button,
  Column,
  EditableText,
  Row,
  ScrollView,
  Text,
  percent,
  shortcut,
  shortcuts,
  UiShortcutRegistry,
  type UiKeyboardEvent,
  type UiModifier,
  type UiNode
} from 'gesso-core';
import { AnimationService, OverlayScope, OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Dialog } from './Dialog';
import { Popover, placementOf } from './Popover';
import { Select } from './Select';
import { TextArea } from './TextInput';

type Mounted = Rendered & {
  readonly anchor: BehaviorSubject<UiNode | null>;
  readonly changes: boolean[];
  readonly presses: string[];
};

/**
 * A page with a trigger, a popover hanging off it, and a button after
 * the trigger that counts its presses, so a press outside the popover
 * can be seen to land.
 */
function mount(
  props: Record<string, unknown> = {},
  options: {
    direction?: 'ltr' | 'rtl';
    width?: number;
    height?: number;
    /** Where the trigger sits in the page. */
    at?: { x: 'start' | 'center' | 'end'; y: 'start' | 'center' | 'end' };
    /** On the page's root, for its shortcuts. */
    modifiers?: UiModifier<never>[];
  } = {}
): Mounted {
  const anchor = new BehaviorSubject<UiNode | null>(null);
  const changes: boolean[] = [];
  const presses: string[] = [];
  const width = options.width ?? 600;
  const height = options.height ?? 400;
  const ui = renderTest(
    Box(
      {
        width: percent(100),
        height: percent(100),
        textDirection: options.direction ?? 'ltr',
        x: options.at?.x ?? 'start',
        y: options.at?.y ?? 'start',
        modifiers: options.modifiers ?? []
      },
      Row(
        { gap: 8, padding: 20 },
        Button(
          {
            ref: (node: UiNode | null) => anchor.next(node),
            label: 'Filters',
            padding: 6
          },
          Text({ text: 'Filters' })
        ),
        Button({ label: 'After', padding: 6, onClick: () => presses.push('After') }, Text({ text: 'After' })),
        createComponent(Popover, {
          anchor,
          label: 'Filter results',
          onOpenChange: (next: boolean) => changes.push(next),
          content: Column(
            { gap: 4 },
            Text({ text: 'Show only' }),
            Button({ label: 'First', padding: 4 }, Text({ text: 'First' })),
            Button({ label: 'Second', padding: 4 }, Text({ text: 'Second' }))
          ),
          ...props
        })
      )
    ),
    { width, height }
  );
  // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
  ui.runtime.services.get(AnimationService).applyReducedMotion(true);
  ui.frame();
  return Object.assign(ui, { anchor, changes, presses });
}

const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;
const panel = (ui: Rendered) => ui.getByRole('dialog', { name: 'Filter results' });
const focused = (ui: Rendered) => ui.runtime.input.focus.focusedNode;

/** A press and release at the middle of a node, through hit testing, as a real pointer makes one. */
function pressOn(ui: Rendered, node: UiNode): void {
  const box = ui.getLayout(node);
  ui.fireEvent.pointerDown(box.x + box.width / 2, box.y + box.height / 2);
  ui.fireEvent.pointerUp(box.x + box.width / 2, box.y + box.height / 2);
  ui.frame();
}

describe('Popover, rendering', () => {
  it('draws nothing until its anchor is pressed, then a panel beside it', () => {
    const ui = mount({ defaultOpen: false });
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(entries(ui)).toHaveLength(0);

    pressOn(ui, ui.getByLabel('Filters'));

    expect(entries(ui)).toHaveLength(1);
    expect(ui.getByText('Show only')).toBeDefined();
    // Under the trigger, its start edge lined up with the trigger's, six
    // pixels below it.
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.x).toBe(trigger.x);
    expect(box.y).toBe(trigger.y + trigger.height + 6);
  });

  it('opens on the side and alignment it is given', () => {
    const ui = mount({ defaultOpen: true, side: 'end', align: 'center' }, { at: { x: 'start', y: 'center' } });
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.x).toBe(trigger.x + trigger.width + 6);
    expect(box.y + box.height / 2).toBeCloseTo(trigger.y + trigger.height / 2, 5);
  });

  it('moves along the anchor’s edge by alignOffset: out past the edge it lines up with, or in', () => {
    // A menu from a button inside a bar, lined up with the bar's edge, 8 before the button's.
    const out = mount({ defaultOpen: true, alignOffset: -8 });
    const trigger = out.getLayout(out.getByLabel('Filters'));
    expect(out.getLayout(panel(out)).x).toBe(trigger.x - 8);
    // From the end edge, in toward the anchor's middle.
    const ended = mount(
      { defaultOpen: true, align: 'end', alignOffset: 4, width: 200 },
      { at: { x: 'center', y: 'start' } }
    );
    const endTrigger = ended.getLayout(ended.getByLabel('Filters'));
    const box = ended.getLayout(panel(ended));
    expect(box.x + box.width).toBe(endTrigger.x + endTrigger.width - 4);
  });

  it('flips above an anchor at the bottom of the window', () => {
    const ui = mount({ defaultOpen: true }, { at: { x: 'start', y: 'end' }, height: 300 });
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.y + box.height).toBe(trigger.y - 6);
  });

  it('stays inside the window beside an anchor at its right edge', () => {
    const ui = mount({ defaultOpen: true, width: 300 }, { at: { x: 'end', y: 'start' }, width: 400 });
    const box = ui.getLayout(panel(ui));
    expect(box.width).toBe(300);
    expect(box.x + box.width).toBeLessThanOrEqual(400);
    expect(box.x).toBeGreaterThanOrEqual(0);
  });

  it('wraps long content at a readable width, and scrolls what the window has no room for', () => {
    const long = 'A sentence that goes on for a while about what this filter does. '.repeat(30);
    const ui = mount({ defaultOpen: true, content: Text({ text: long }) }, { height: 300 });
    const box = ui.getLayout(panel(ui));
    expect(box.width).toBe(360);
    // Under a trigger near the top, the room below is what it gets.
    expect(box.y + box.height).toBeLessThanOrEqual(300);
  });

  it('draws the content alone when it is not framed, as wide as the panel', () => {
    const content = Box({ label: 'Own frame', width: 240, height: 80 });
    const framed = mount({ defaultOpen: true, width: 240, content });
    const own = framed.getLayout(framed.getByLabel('Own frame'));
    // Inside the frame, 12 pixels of padding on each side.
    expect(own.x - framed.getLayout(panel(framed)).x).toBe(12);
    expect(panel(framed).properties.get('borderWidth')).toBe(1);

    const bare = mount({ defaultOpen: true, width: 240, framed: false, content });
    const box = bare.getLayout(panel(bare));
    const inner = bare.getLayout(bare.getByLabel('Own frame'));
    expect(inner.x).toBe(box.x);
    expect(inner.y).toBe(box.y);
    expect(box.width).toBe(240);
    expect(box.height).toBe(80);
    expect(panel(bare).properties.get('borderWidth')).toBeUndefined();
    expect(panel(bare).properties.get('backgroundColor')).toBeUndefined();
  });

  it('leaves room round content that brings its own frame for that frame’s shadow, and a press there is outside', () => {
    const content = Box({ label: 'Own frame', width: 240, height: 80, boxShadows: 'medium' });
    const ui = mount({ defaultOpen: true, width: 240, framed: false, content });
    const box = ui.getLayout(panel(ui));
    // The clip that scrolls the content is wider than the panel on every side.
    let clip = ui.getByLabel('Own frame').parent;
    while (clip !== null && clip.properties.get('overflow') !== 'auto') clip = clip.parent;
    const room = ui.getLayout(clip!);
    expect(box.x - room.x).toBeGreaterThanOrEqual(20);
    expect(box.y - room.y).toBeGreaterThanOrEqual(20);
    expect(room.x + room.width - (box.x + box.width)).toBeGreaterThanOrEqual(20);
    expect(room.y + room.height - (box.y + box.height)).toBeGreaterThanOrEqual(20);
    // The panel is still the content's size.
    expect(box).toMatchObject({ width: 240, height: 80 });

    // A press just below the panel, where only the shadow is, closes it.
    ui.fireEvent.pointerDown(box.x + 20, box.y + box.height + 8);
    ui.fireEvent.pointerUp(box.x + 20, box.y + box.height + 8);
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
  });
});

describe('Popover, as wide as its anchor', () => {
  it('lays its content out at its anchor’s width, and follows the anchor when that changes', () => {
    const anchor = new BehaviorSubject<UiNode | null>(null);
    const wide = new BehaviorSubject(220);
    const ui = renderTest(
      Box(
        { width: percent(100), height: percent(100), x: 'start', y: 'start' },
        Column(
          { padding: 20 },
          Box({ ref: (node: UiNode | null) => anchor.next(node), label: 'Field', width: wide, height: 32 }),
          createComponent(Popover, {
            anchor,
            label: 'Filter results',
            defaultOpen: true,
            width: 'anchor',
            framed: false,
            content: Column(
              {},
              Text({ text: 'One' }),
              Text({ text: 'An option that says a great deal more than its field is wide. '.repeat(3) })
            )
          })
        )
      ),
      { width: 600, height: 400 }
    );
    ui.frame();
    const field = ui.getLayout(ui.getByLabel('Field'));
    expect(ui.getLayout(panel(ui))).toMatchObject({ x: field.x, width: 220 });

    wide.next(300);
    ui.frame();
    expect(ui.getLayout(panel(ui)).width).toBe(300);
  });
});

describe('Popover, controlled and uncontrolled', () => {
  it('owns its own state with defaultOpen, and reports each change', () => {
    const ui = mount({ defaultOpen: true });
    expect(entries(ui)).toHaveLength(1);

    pressOn(ui, ui.getByLabel('Filters'));
    expect(entries(ui)).toHaveLength(0);
    pressOn(ui, ui.getByLabel('Filters'));
    expect(entries(ui)).toHaveLength(1);
    expect(ui.changes).toEqual([false, true]);
  });

  it('asks rather than acts when the application owns the state', () => {
    const open = new BehaviorSubject(false);
    const ui = mount({ open });

    // The anchor's press is a request: nothing opens until it is granted.
    pressOn(ui, ui.getByLabel('Filters'));
    expect(ui.changes).toEqual([true]);
    expect(entries(ui)).toHaveLength(0);

    open.next(true);
    ui.frame();
    expect(entries(ui)).toHaveLength(1);

    // Escape asks to close, and an application that does not write the
    // value back keeps it open.
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.changes).toEqual([true, false]);
    expect(entries(ui)).toHaveLength(1);

    // So does a press outside.
    pressOn(ui, ui.getByLabel('After'));
    expect(ui.changes).toEqual([true, false, false]);
    expect(entries(ui)).toHaveLength(1);

    // A write of false closes it, and is not reported back as a request.
    open.next(false);
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.changes).toEqual([true, false, false]);
  });

  it('refuses to be given both open and defaultOpen', () => {
    expect(() => mount({ open: false, defaultOpen: true })).toThrow(/both 'open' and 'defaultOpen'/);
  });
});

describe('Popover, keyboard', () => {
  it('opens from the keyboard and moves focus into the panel', () => {
    const ui = mount({ defaultOpen: false });
    ui.fireEvent.focus(ui.getByLabel('Filters'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    expect(entries(ui)).toHaveLength(1);
    expect(panel(ui)).toHaveFocus();
  });

  it('focuses initialFocus when it names a node inside the panel', () => {
    const field = new BehaviorSubject<UiNode | null>(null);
    const ui = mount({
      defaultOpen: false,
      initialFocus: field,
      content: Column(
        Text({ text: 'Name' }),
        EditableText({ ref: (node: UiNode | null) => field.next(node), label: 'Name', value: '', width: 120 })
      )
    });
    pressOn(ui, ui.getByLabel('Filters'));
    expect(ui.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  });

  it('closes on Escape and gives the keyboard back to the anchor', () => {
    const ui = mount({ defaultOpen: false });
    ui.fireEvent.focus(ui.getByLabel('Filters'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByLabel('Filters')).toHaveFocus();
  });

  it('walks its own controls with Tab, then leaves to what follows the anchor and closes', () => {
    const ui = mount({ defaultOpen: false });
    ui.fireEvent.focus(ui.getByLabel('Filters'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('First')).toHaveFocus();
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('Second')).toHaveFocus();
    ui.fireEvent.keyDown('Tab');
    ui.frame();

    // Not the top of the page, which is where the focus manager's own
    // walk would have wrapped to from the overlay layer.
    expect(entries(ui)).toHaveLength(0);
    expect(focused(ui)?.properties.get('label')).toBe('After');
  });

  it('leaves back to the anchor with Shift+Tab from its first control, and closes', () => {
    const ui = mount({ defaultOpen: false });
    ui.fireEvent.focus(ui.getByLabel('Filters'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('First')).toHaveFocus();

    ui.fireEvent.keyDown('Tab', { shift: true });
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByLabel('Filters')).toHaveFocus();
  });

  it('puts focus back on the anchor when the application closes it from inside', () => {
    const open = new BehaviorSubject(true);
    const ui = mount({ open });
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('First')).toHaveFocus();

    open.next(false);
    ui.frame();
    expect(ui.getByLabel('Filters')).toHaveFocus();
  });
});

describe('Popover, Tab and the controls inside it', () => {
  it('lets Tab leave a TextArea inside it, as it does anywhere in the library', () => {
    // A TextArea does not take Tab for a tab character (see its page):
    // Tab leaves the field. Inside the panel that means the next control
    // in the panel, and after the last one out beside the anchor.
    const notes: string[] = [];
    const ui = mount({
      defaultOpen: true,
      content: Column(
        createComponent(TextArea, { label: 'Notes', defaultValue: 'a', onChange: (next: string) => notes.push(next) }),
        Button({ label: 'Done', padding: 4 }, Text({ text: 'Done' }))
      )
    });
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByRole('textbox', { name: 'Notes' })).toHaveFocus();

    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('Done')).toHaveFocus();
    expect(notes).toEqual([]);
    expect(entries(ui)).toHaveLength(1);

    ui.fireEvent.keyDown('Tab', { shift: true });
    expect(ui.getByRole('textbox', { name: 'Notes' })).toHaveFocus();
    expect(entries(ui)).toHaveLength(1);
  });

  it('leaves Tab to a control inside it that consumes the key', () => {
    // A code field, say, that indents on Tab: it cancels the key, and
    // the panel acts only on a Tab nothing inside it used.
    const field = new BehaviorSubject<UiNode | null>(null);
    const indents: string[] = [];
    const ui = mount({
      defaultOpen: true,
      initialFocus: field,
      content: Column(
        EditableText({
          ref: (node: UiNode | null) => field.next(node),
          label: 'Code',
          value: '',
          multiline: true,
          width: 160,
          onKeyDown: (event: UiKeyboardEvent) => {
            if (event.key === 'Tab') {
              indents.push(event.modifiers.shift ? 'out' : 'in');
              event.preventDefault();
            }
          }
        }),
        Button({ label: 'Done', padding: 4 }, Text({ text: 'Done' }))
      )
    });
    expect(ui.getByRole('textbox', { name: 'Code' })).toHaveFocus();

    ui.fireEvent.keyDown('Tab');
    ui.fireEvent.keyDown('Tab', { shift: true });
    ui.frame();

    expect(indents).toEqual(['in', 'out']);
    expect(ui.getByRole('textbox', { name: 'Code' })).toHaveFocus();
    expect(entries(ui)).toHaveLength(1);
    expect(ui.changes).toEqual([]);
  });
});

describe('Popover, focus leaving by other routes', () => {
  it('closes when focus is moved outside it by code, and leaves focus where it went', () => {
    const ui = mount({ defaultOpen: true });
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByLabel('First')).toHaveFocus();

    ui.fireEvent.focus(ui.getByLabel('After'));
    ui.frame();

    expect(entries(ui)).toHaveLength(0);
    expect(ui.changes).toEqual([false]);
    // Not pulled back to the anchor: where focus went was somebody's choice.
    expect(ui.getByLabel('After')).toHaveFocus();
  });

  it('closes when a shortcut focuses a control outside it', () => {
    const registry = new UiShortcutRegistry();
    let ui: Mounted | null = null;
    ui = mount(
      { defaultOpen: true },
      {
        modifiers: [
          shortcuts({ registry }),
          shortcut({
            registry,
            keys: 'Mod+j',
            label: 'Jump to After',
            scoped: false,
            run: () => ui!.runtime.input.focus.focus(ui!.getByLabel('After'))
          })
        ] as UiModifier<never>[]
      }
    );
    expect(panel(ui)).toHaveFocus();

    ui.fireEvent.keyDown('j', { ctrl: true, meta: true });
    ui.frame();
    expect(ui.getByLabel('After')).toHaveFocus();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.changes).toEqual([false]);
  });

  it('closes when an assistive technology moves focus outside it', () => {
    const ui = mount({ defaultOpen: true });
    ui.runtime.applySemanticsAction({ id: ui.getByLabel('After').id, action: 'focus' });
    ui.frame();
    expect(ui.getByLabel('After')).toHaveFocus();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.changes).toEqual([false]);
  });

  it('asks once, and an owner who refuses keeps it open', () => {
    const open = new BehaviorSubject(true);
    const ui = mount({ open });
    expect(panel(ui)).toHaveFocus();

    ui.fireEvent.focus(ui.getByLabel('After'));
    ui.frame();
    expect(ui.changes).toEqual([false]);
    expect(entries(ui)).toHaveLength(1);
    expect(ui.getByLabel('After')).toHaveFocus();
  });

  it('stays open when focus goes to its anchor', () => {
    const ui = mount({ defaultOpen: true });
    ui.fireEvent.focus(ui.getByLabel('Filters'));
    ui.frame();
    expect(entries(ui)).toHaveLength(1);
    expect(ui.changes).toEqual([]);
  });

  it('does not close on opening while focus is elsewhere, before focus has come in', () => {
    const open = new BehaviorSubject(false);
    const ui = mount({ open });
    ui.fireEvent.focus(ui.getByLabel('After'));

    open.next(true);
    ui.frame();
    expect(entries(ui)).toHaveLength(1);
    expect(panel(ui)).toHaveFocus();
    expect(ui.changes).toEqual([]);
  });

  it('asks only once for a press outside that also moves focus', () => {
    const open = new BehaviorSubject(true);
    const ui = mount({ open });
    pressOn(ui, ui.getByLabel('After'));
    expect(ui.getByLabel('After')).toHaveFocus();
    expect(ui.changes).toEqual([false]);
  });

  it('keeps open while focus is in a nested popover, and closes both when it goes outside', () => {
    const inner = new BehaviorSubject<UiNode | null>(null);
    const ui = mount({
      defaultOpen: true,
      content: Column(
        Button({ ref: (node: UiNode | null) => inner.next(node), label: 'More', padding: 4 }, Text({ text: 'More' })),
        createComponent(Popover, { anchor: inner, label: 'More options', content: Text({ text: 'Inner text' }) })
      )
    });
    pressOn(ui, ui.getByLabel('More'));
    expect(ui.getByRole('dialog', { name: 'More options' })).toHaveFocus();
    expect(entries(ui)).toHaveLength(2);

    ui.fireEvent.focus(ui.getByLabel('After'));
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByLabel('After')).toHaveFocus();
  });

  it('keeps open while focus is in a select’s list opened from inside it', () => {
    const ui = mount({
      defaultOpen: true,
      content: createComponent(Select, {
        label: 'Sort',
        defaultValue: 'new',
        options: [
          { value: 'new', label: 'Newest' },
          { value: 'old', label: 'Oldest' }
        ]
      })
    });
    ui.fireEvent.focus(ui.getByRole('combobox', { name: 'Sort' }));
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(entries(ui)).toHaveLength(2);
    // Focus is in the select's own entry, outside the panel's subtree.
    expect(isIn(panel(ui), focused(ui)!)).toBe(false);
    expect(ui.changes).toEqual([]);

    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries(ui)).toHaveLength(1);
    expect(ui.getByRole('combobox', { name: 'Sort' })).toHaveFocus();
    expect(ui.changes).toEqual([]);
  });
});

function isIn(root: UiNode, node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at === root) {
      return true;
    }
  }
  return false;
}

describe('Popover, pointer', () => {
  it('is not modal: a press outside closes it and still lands on what was pressed', () => {
    const ui = mount({ defaultOpen: true });
    pressOn(ui, ui.getByLabel('After'));

    expect(entries(ui)).toHaveLength(0);
    expect(ui.presses).toEqual(['After']);
    // Focus went where the press put it, not back to the anchor.
    expect(ui.getByLabel('After')).toHaveFocus();
    // There was no backdrop to take it, and nothing dims the page.
    expect(ui.changes).toEqual([false]);
  });

  it('stays open for a press inside it, and for the wheel', () => {
    const ui = mount({ defaultOpen: true });
    pressOn(ui, ui.getByLabel('First'));
    expect(entries(ui)).toHaveLength(1);

    ui.fireEvent.wheel({ x: 500, y: 300, deltaY: 40 });
    ui.frame();
    expect(entries(ui)).toHaveLength(1);
  });

  it('keeps open while a select inside it is used', () => {
    const chosen: string[] = [];
    const ui = mount({
      defaultOpen: true,
      content: createComponent(Select, {
        label: 'Sort',
        defaultValue: 'new',
        options: [
          { value: 'new', label: 'Newest' },
          { value: 'old', label: 'Oldest' }
        ],
        onChange: (value: string) => chosen.push(value)
      })
    });

    pressOn(ui, ui.getByRole('combobox', { name: 'Sort' }));
    expect(entries(ui)).toHaveLength(2);
    // The option is in the select's own entry, outside the panel's
    // subtree, and is still a press inside the popover.
    pressOn(ui, ui.getByRole('option', { name: 'Oldest' }));

    expect(chosen).toEqual(['old']);
    expect(entries(ui)).toHaveLength(1);
    expect(ui.queryByRole('dialog', { name: 'Filter results' })).not.toBeNull();
  });

  it('closes a nested popover on a press in the outer one, and keeps the outer open', () => {
    const inner = new BehaviorSubject<UiNode | null>(null);
    const ui = mount({
      defaultOpen: true,
      content: Column(
        // Above the inner trigger, so the inner panel, which opens below
        // it, does not cover the text being pressed.
        Text({ text: 'Outer text' }),
        Button({ ref: (node: UiNode | null) => inner.next(node), label: 'More', padding: 4 }, Text({ text: 'More' })),
        createComponent(Popover, { anchor: inner, label: 'More options', content: Text({ text: 'Inner text' }) })
      )
    });

    pressOn(ui, ui.getByLabel('More'));
    expect(entries(ui)).toHaveLength(2);
    pressOn(ui, ui.getByText('Inner text'));
    expect(entries(ui)).toHaveLength(2);

    pressOn(ui, ui.getByText('Outer text'));
    expect(entries(ui)).toHaveLength(1);
    expect(ui.queryByRole('dialog', { name: 'More options' })).toBeNull();
  });
});

describe('Popover, semantics', () => {
  it('is a non-modal dialog with a name and a description', () => {
    const ui = mount({ defaultOpen: true, description: 'Narrows the list below.' });
    expect(panel(ui)).toHaveSemantics({ role: 'dialog', name: 'Filter results' });
    const record = ui.getSemantics(panel(ui));
    expect(record.description).toBe('Narrows the list below.');
    expect(record.states ?? []).not.toContain('modal');
  });

  it('hands the panel to panelRef, for the trigger to say it controls it', () => {
    const node = new BehaviorSubject<UiNode | null>(null);
    const ui = mount({ defaultOpen: true, panelRef: (next: UiNode | null) => node.next(next) });
    expect(node.value).toBe(panel(ui));

    pressOn(ui, ui.getByLabel('Filters'));
    expect(node.value).toBeNull();
  });
});

describe('Popover, motion report', () => {
  it('says where an open panel goes when it closes, which a board drawn open never shows', () => {
    const ui = mount({ defaultOpen: true });
    const [report] = ui.runtime.inspectNode(panel(ui)).motion ?? [];
    expect(report).toMatchObject({ kind: 'motion', initial: { opacity: 0.001 }, exit: { opacity: 0.001 } });
    expect(report.leavesAfter).toBeUndefined();
  });
});

describe('Popover, disabled', () => {
  it('does not open on a press, and closes when disabled while open', () => {
    const disabled = new BehaviorSubject(true);
    const ui = mount({ defaultOpen: false, disabled });
    pressOn(ui, ui.getByLabel('Filters'));
    expect(entries(ui)).toHaveLength(0);
    expect(ui.changes).toEqual([]);

    disabled.next(false);
    pressOn(ui, ui.getByLabel('Filters'));
    expect(entries(ui)).toHaveLength(1);

    disabled.next(true);
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
  });
});

describe('Popover, right to left', () => {
  it('opens at the anchor’s start edge, which is its right', () => {
    const ui = mount({ defaultOpen: true, width: 200 }, { direction: 'rtl', at: { x: 'center', y: 'start' } });
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.x + box.width).toBe(trigger.x + trigger.width);
  });

  it('moves alignOffset out past its start edge, which is the anchor’s right', () => {
    const ui = mount(
      { defaultOpen: true, width: 200, alignOffset: -8 },
      { direction: 'rtl', at: { x: 'center', y: 'start' } }
    );
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.x + box.width).toBe(trigger.x + trigger.width + 8);
  });

  it('opens on the end side to the anchor’s left', () => {
    const ui = mount({ defaultOpen: true, side: 'end' }, { direction: 'rtl', at: { x: 'center', y: 'center' } });
    const trigger = ui.getLayout(ui.getByLabel('Filters'));
    const box = ui.getLayout(panel(ui));
    expect(box.x + box.width).toBe(trigger.x - 6);
  });

  it('lays out its content right to left, where only part of the page reads that way', () => {
    // The panel is drawn in the overlay layer, under the application's
    // root rather than under the section the anchor is in, so the
    // section's direction has to be carried across to it.
    const anchor = new BehaviorSubject<UiNode | null>(null);
    const ui = renderTest(
      Column(
        { width: percent(100), height: percent(100), textDirection: 'ltr' },
        Row(
          { textDirection: 'rtl', padding: 20, x: 'center' },
          Button(
            { ref: (node: UiNode | null) => anchor.next(node), label: 'Filters', padding: 6 },
            Text({ text: 'Filters' })
          ),
          createComponent(Popover, {
            anchor,
            defaultOpen: true,
            label: 'Filter results',
            content: Row(
              { gap: 4 },
              Button({ label: 'First', padding: 4 }, Text({ text: 'First' })),
              Button({ label: 'Second', padding: 4 }, Text({ text: 'Second' }))
            )
          })
        )
      ),
      { width: 600, height: 400 }
    );
    // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    ui.frame();
    expect(ui.getLayout(ui.getByLabel('First')).x).toBeGreaterThan(ui.getLayout(ui.getByLabel('Second')).x);
  });

  it('names its side and alignment as the overlay layer does, which resolves them in the anchor’s direction', () => {
    expect(placementOf('bottom', 'start')).toBe('bottom-start');
    expect(placementOf('top', 'end')).toBe('top-end');
    expect(placementOf('top', 'center')).toBe('top');
    expect(placementOf('start', 'start')).toBe('start-start');
    expect(placementOf('end', 'end')).toBe('end-end');
    expect(placementOf('end', 'center')).toBe('end');
  });
});

describe('Popover inside a dialog', () => {
  it('can still take focus, where the dialog confines it', () => {
    const anchor = new BehaviorSubject<UiNode | null>(null);
    const open = new BehaviorSubject(true);
    const ui = renderTest(
      Column(
        createComponent(Dialog, {
          open,
          title: 'Settings',
          content: Column(
            Button(
              { ref: (node: UiNode | null) => anchor.next(node), label: 'Help', padding: 4 },
              Text({ text: 'Help' })
            ),
            createComponent(Popover, {
              anchor,
              label: 'About this setting',
              content: ScrollView({ height: 40 }, Button({ label: 'Learn more' }, Text({ text: 'Learn more' })))
            })
          )
        })
      ),
      { width: 500, height: 400 }
    );
    // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    ui.frame();
    ui.frame(1000);
    ui.fireEvent.focus(ui.getByLabel('Help'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.getByRole('dialog', { name: 'About this setting' })).toHaveFocus();

    ui.fireEvent.keyDown('Escape');
    ui.frame();
    // Escape closed the popover and not the dialog under it.
    expect(ui.queryByRole('dialog', { name: 'About this setting' })).toBeNull();
    expect(ui.getByRole('dialog', { name: 'Settings' })).toBeDefined();
    expect(ui.getByLabel('Help')).toHaveFocus();
  });
});

describe('Popover in OverlayScopes', () => {
  /**
   * A design tool's canvas: two screens side by side, each in its own
   * scope with its Filters popover open from the start, as a state of
   * the screen drawn on a board.
   */
  function canvas() {
    const screens = ['Desktop', 'Laptop'].map(name => ({
      name,
      anchor: new BehaviorSubject<UiNode | null>(null),
      changes: [] as boolean[]
    }));
    const ui = renderTest(
      Row(
        { gap: 20, width: percent(100), height: percent(100) },
        Button({ label: 'Tool', padding: 6 }, Text({ text: 'Tool' })),
        ...screens.map(screen =>
          Box(
            { width: 300, height: 300 },
            createComponent(OverlayScope, {
              children: Column(
                { padding: 20, gap: 8 },
                Button(
                  {
                    ref: (node: UiNode | null) => screen.anchor.next(node),
                    label: `${screen.name} filters`,
                    padding: 6
                  },
                  Text({ text: 'Filters' })
                ),
                Button({ label: `${screen.name} after`, padding: 6 }, Text({ text: 'After' })),
                createComponent(Popover, {
                  anchor: screen.anchor,
                  open: new BehaviorSubject(true),
                  label: `${screen.name} options`,
                  onOpenChange: (next: boolean) => screen.changes.push(next),
                  content: Button({ label: `${screen.name} first`, padding: 4 }, Text({ text: 'First' }))
                })
              )
            })
          )
        )
      ),
      { width: 800, height: 400 }
    );
    // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    ui.frame();
    return Object.assign(ui, { screens });
  }

  it('keeps every screen’s popover open when each takes focus as it opens', () => {
    const ui = canvas();
    expect(ui.queryByRole('dialog', { name: 'Desktop options' })).not.toBeNull();
    expect(ui.queryByRole('dialog', { name: 'Laptop options' })).not.toBeNull();
    expect(ui.screens.map(screen => screen.changes)).toEqual([[], []]);
  });

  it('stays open when focus moves to another scope, or to the tool around them', () => {
    const ui = canvas();
    ui.fireEvent.focus(ui.getByLabel('Desktop first'));
    ui.frame();
    ui.fireEvent.focus(ui.getByLabel('Laptop first'));
    ui.frame();
    ui.fireEvent.focus(ui.getByLabel('Tool'));
    ui.frame();
    expect(ui.queryByRole('dialog', { name: 'Desktop options' })).not.toBeNull();
    expect(ui.queryByRole('dialog', { name: 'Laptop options' })).not.toBeNull();
    expect(ui.screens.map(screen => screen.changes)).toEqual([[], []]);
  });

  it('stays open for a press on the tool or in another scope, and closes for one in its own', () => {
    const ui = canvas();
    pressOn(ui, ui.getByLabel('Tool'));
    pressOn(ui, ui.getByLabel('Laptop after'));
    expect(ui.queryByRole('dialog', { name: 'Desktop options' })).not.toBeNull();
    expect(ui.screens[0]!.changes).toEqual([]);

    pressOn(ui, ui.getByLabel('Desktop after'));
    expect(ui.screens[0]!.changes).toEqual([false]);
  });

  it('closes a popover outside every scope for a press inside one, as for any press outside it', () => {
    const anchor = new BehaviorSubject<UiNode | null>(null);
    const changes: boolean[] = [];
    const ui = renderTest(
      Row(
        { gap: 20, width: percent(100), height: percent(100) },
        Button({ ref: (node: UiNode | null) => anchor.next(node), label: 'Menu', padding: 6 }, Text({ text: 'Menu' })),
        createComponent(Popover, {
          anchor,
          open: new BehaviorSubject(true),
          label: 'Menu options',
          onOpenChange: (next: boolean) => changes.push(next),
          content: Button({ label: 'Option', padding: 4 }, Text({ text: 'Option' }))
        }),
        Box(
          { width: 300, height: 300 },
          createComponent(OverlayScope, {
            children: Button({ label: 'In the screen', padding: 6 }, Text({ text: 'In' }))
          })
        )
      ),
      { width: 800, height: 400 }
    );
    // Closes here are about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);
    ui.frame();
    pressOn(ui, ui.getByLabel('In the screen'));
    expect(changes).toEqual([false]);
  });

  it('still closes when focus leaves it for another control in its own scope', () => {
    const ui = canvas();
    ui.fireEvent.focus(ui.getByLabel('Desktop first'));
    ui.frame();
    ui.fireEvent.focus(ui.getByLabel('Desktop after'));
    ui.frame();
    expect(ui.screens[0]!.changes).toEqual([false]);
    expect(ui.screens[1]!.changes).toEqual([]);
  });
});
