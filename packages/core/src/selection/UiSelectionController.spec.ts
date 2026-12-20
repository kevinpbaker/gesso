import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { LayoutEngine } from '../layout/LayoutEngine';
import { Constraints } from '../layout/LayoutTypes';
import { CharacterCountTextMeasurer } from '../layout/TextMeasurer';
import { UiHitTester } from '../input/UiHitTester';
import { noKeyModifiers, type UiKeyModifiers } from '../input/UiInputEvent';
import { UiSelectionController } from './UiSelectionController';
import { selectionRangeOf } from './UiSelectable';

/**
 * 10px glyphs on a 10px font and a 12px line, so a click at x=25 on a
 * line is unambiguously between the second and third character.
 *
 * The page is a column of two paragraphs and a button, wide enough that
 * each paragraph is one line:
 *
 *   y  0..12   'hello world'   (110 wide)
 *   y 12..24   'second line'   (110 wide)
 *   y 24..36   button, label 'Save'
 */
const measurer = new CharacterCountTextMeasurer({ glyphWidth: 1 });

interface Scene {
  root: UiNode;
  first: UiNode;
  second: UiNode;
  label: UiNode;
  controller: UiSelectionController;
  copied: string[];
  blurred: number;
  dirty: UiNode[];
  press(node: UiNode | null, x: number, y: number, modifiers?: UiKeyModifiers): void;
  drag(x: number, y: number): void;
}

/**
 * `first` replaces the first paragraph's properties, so a case can make
 * it clamped or ellipsised without building a page of its own.
 */
function scene(options: { first?: Record<string, unknown> } = {}): Scene {
  const graph = new UiGraph();
  const engine = new LayoutEngine(measurer);
  let ids = 0;
  const node = (type: UiNodeType, props: Record<string, unknown> = {}): UiNode => {
    const created = graph.createNode(`n${ids++}`, type);
    for (const [key, value] of Object.entries(props)) {
      created.setProperty(key, value);
    }
    return created;
  };

  const font = { fontSize: 10, lineHeight: 12 };
  const root = node(UiNodeType.Column, { width: 200, height: 200 });
  const first = node(UiNodeType.Text, { text: 'hello world', ...font, ...options.first });
  const second = node(UiNodeType.Text, { text: 'second line', ...font });
  const button = node(UiNodeType.Button);
  const label = node(UiNodeType.Text, { text: 'Save', ...font });
  graph.appendChild(button, label);
  graph.appendChild(root, first);
  graph.appendChild(root, second);
  graph.appendChild(root, button);
  engine.layout(root, Constraints.loose(200, 200));

  const copied: string[] = [];
  const dirty: UiNode[] = [];
  const state = { blurred: 0 };
  const hitTester = new UiHitTester(engine, root);
  const controller = new UiSelectionController(
    {
      recordFor: target => engine.recordFor(target),
      visibleBox: target => engine.visibleBox(target),
      screenBox: target => engine.screenBox(target),
      measurer,
      markDirty: target => dirty.push(target),
      root: () => root,
      copy: text => copied.push(text),
      blurEditable: () => state.blurred++,
      now: () => 0
    },
    hitTester,
    { platform: 'other' }
  );

  return {
    root,
    first,
    second,
    label,
    controller,
    copied,
    get blurred() {
      return state.blurred;
    },
    dirty,
    press: (target, x, y, modifiers = noKeyModifiers()) => controller.pointerDown(target, x, y, modifiers),
    drag: (x, y) => controller.pointerMove(x, y)
  };
}

function ranges(scene: Scene): (string | undefined)[] {
  return [scene.first, scene.second, scene.label].map(node => {
    const range = selectionRangeOf(node);
    return range === undefined ? undefined : `${range.start}-${range.end}`;
  });
}

describe('UiSelectionController', () => {
  describe('pointer', () => {
    it('selects within one node as the pointer drags across it', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      expect(s.controller.hasSelection).toBe(false);
      s.drag(70, 5);
      expect(ranges(s)).toEqual(['2-7', undefined, undefined]);
      expect(s.controller.selectedText()).toBe('llo w');
    });

    it('counts each change to the selection, and nothing that leaves it as it was', () => {
      const s = scene();
      const start = s.controller.revision;
      s.press(s.first, 20, 5);
      s.drag(70, 5);
      const dragged = s.controller.revision;
      expect(dragged).toBeGreaterThan(start);

      // The same point again selects the same range.
      s.drag(70, 5);
      expect(s.controller.revision).toBe(dragged);

      s.controller.clear();
      expect(s.controller.revision).toBeGreaterThan(dragged);
      const cleared = s.controller.revision;
      s.controller.clear();
      expect(s.controller.revision).toBe(cleared);
    });

    it('selects backwards when the drag goes left', () => {
      const s = scene();
      s.press(s.first, 70, 5);
      s.drag(20, 5);
      expect(s.controller.selectedText()).toBe('llo w');
    });

    it('runs a selection across nodes in document order', () => {
      const s = scene();
      s.press(s.first, 60, 5);
      s.drag(30, 17);
      // The tail of the first paragraph, the head of the second, joined
      // by the break a reader would expect when pasting.
      expect(ranges(s)).toEqual(['6-11', '0-3', undefined]);
      expect(s.controller.selectedText()).toBe('world\nsec');
    });

    it('keeps the anchor when the drag turns back on itself', () => {
      const s = scene();
      s.press(s.first, 60, 5);
      s.drag(30, 17);
      s.drag(20, 5);
      expect(ranges(s)).toEqual(['2-6', undefined, undefined]);
    });

    it('extends to the nearest text when the pointer leaves it', () => {
      const s = scene();
      s.press(s.first, 60, 5);
      // Below every paragraph and past the right edge: the drag keeps
      // selecting to the end of the last one it can reach.
      s.drag(190, 190);
      expect(ranges(s)).toEqual(['6-11', '0-11', undefined]);
    });

    it('selects the word under a double press and the line under a third', () => {
      const s = scene();
      s.press(s.first, 25, 5);
      s.press(s.first, 25, 5);
      expect(s.controller.selectedText()).toBe('hello');
      s.press(s.first, 25, 5);
      expect(s.controller.selectedText()).toBe('hello world');
    });

    it('extends from the existing anchor when Shift is held', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      s.press(s.second, 30, 17, { ...noKeyModifiers(), shift: true });
      expect(ranges(s)).toEqual(['2-11', '0-3', undefined]);
    });

    it('clears on a press outside any text, and on empty space', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      s.drag(70, 5);
      expect(s.controller.hasSelection).toBe(true);
      s.press(s.label, 10, 29);
      expect(s.controller.hasSelection).toBe(false);

      s.press(s.first, 20, 5);
      s.drag(70, 5);
      s.press(null, 500, 500);
      expect(s.controller.hasSelection).toBe(false);
    });

    it('never selects a button label', () => {
      const s = scene();
      s.press(s.label, 10, 29);
      s.drag(30, 29);
      expect(ranges(s)).toEqual([undefined, undefined, undefined]);
    });

    it('ends editing when a selection starts, so only one is lit', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      expect(s.blurred).toBe(1);
    });

    it('stops extending after the pointer is released', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      s.drag(70, 5);
      s.controller.pointerUp();
      s.drag(110, 5);
      expect(ranges(s)).toEqual(['2-7', undefined, undefined]);
    });

    it('repaints only the nodes whose range changed', () => {
      const s = scene();
      s.press(s.first, 20, 5);
      s.dirty.length = 0;
      s.drag(70, 5);
      expect(s.dirty).toEqual([s.first]);
      s.dirty.length = 0;
      s.drag(30, 17);
      // The first paragraph grew to its end and the second gained a head.
      expect(s.dirty).toEqual([s.first, s.second]);
    });
  });

  /**
   * `text-overflow` is presentation: the text the ellipsis stands for is
   * still the node's, and a browser copies it once a selection reaches
   * the ellipsis. The page here is 200 wide, so the first paragraph
   * draws 'Brand Story & Brand…' — nineteen glyphs, x 0..190, and the
   * ellipsis at 190..200 — and hides the rest.
   */
  describe('truncated text', () => {
    const ctrl = { ...noKeyModifiers(), ctrl: true };
    const TITLE = 'Brand Story & Brand Attribute Management';
    const ellipsised = { text: TITLE, maxLines: 1, textOverflow: 'ellipsis' };

    function copy(s: Scene): string | undefined {
      s.controller.handleKey('c', ctrl);
      return s.copied.at(-1);
    }

    it('copies the hidden tail once a drag reaches the ellipsis', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 2, 5);
      s.drag(197, 5);
      expect(copy(s)).toBe(TITLE);
    });

    it('copies the hidden tail when the drag runs on past the ellipsis', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 62, 5);
      // Off the right edge of the page, beside the line.
      s.drag(400, 5);
      expect(copy(s)).toBe('Story & Brand Attribute Management');
    });

    it('copies only what is drawn when the drag stops short of the ellipsis', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 2, 5);
      // The right half of the last drawn glyph: the boundary before the
      // ellipsis, not the text behind it.
      s.drag(188, 5);
      expect(copy(s)).toBe('Brand Story & Brand');
    });

    it('copies the hidden tail from an anchor on the ellipsis dragged backwards', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 198, 5);
      expect(s.controller.hasSelection).toBe(false);
      s.drag(142, 5);
      expect(copy(s)).toBe('Brand Attribute Management');
    });

    it('takes the whole truncated node when a drag runs on into the next one', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 142, 5);
      s.drag(30, 17);
      expect(copy(s)).toBe('Brand Attribute Management\nsec');
    });

    it('selects all of the text, the hidden tail included', () => {
      const s = scene({ first: ellipsised });
      s.controller.handleKey('a', ctrl);
      expect(copy(s)).toBe(`${TITLE}\nsecond line`);
    });

    it('takes a whole word when the ellipsis cuts it, and the whole line on a third press', () => {
      // Unwrapped, the line is cut mid-word: 'Brand Story & Brand…' with
      // 'name Management' hidden.
      const s = scene({
        first: { text: 'Brand Story & Brandname Management', maxLines: 1, textWrap: 'none', textOverflow: 'ellipsis' }
      });
      s.press(s.first, 165, 5);
      s.press(s.first, 165, 5);
      expect(copy(s)).toBe('Brandname');
      s.press(s.first, 165, 5);
      expect(copy(s)).toBe('Brand Story & Brandname Management');
    });

    it('takes a visible word whole without reaching into the hidden tail', () => {
      const s = scene({ first: ellipsised });
      s.press(s.first, 165, 5);
      s.press(s.first, 165, 5);
      expect(copy(s)).toBe('Brand');
    });

    it('copies the lines maxLines dropped once a drag passes the last kept line', () => {
      // 70 wide: 'Brand', 'Story &' and 'Brand…', with the ellipsis at
      // 50..60 on the third line and everything after it dropped.
      const s = scene({ first: { text: TITLE, width: 70, maxLines: 3, textOverflow: 'ellipsis' } });
      s.press(s.first, 2, 17);
      s.drag(58, 29);
      expect(copy(s)).toBe('Story & Brand Attribute Management');
    });
  });

  describe('keyboard', () => {
    const ctrl = { ...noKeyModifiers(), ctrl: true };

    it('copies the selection', () => {
      const s = scene();
      s.press(s.first, 60, 5);
      s.drag(30, 17);
      expect(s.controller.handleKey('c', ctrl)).toBe(true);
      expect(s.copied).toEqual(['world\nsec']);
    });

    it('leaves copy alone when nothing is selected', () => {
      const s = scene();
      expect(s.controller.handleKey('c', ctrl)).toBe(false);
      expect(s.copied).toEqual([]);
    });

    it('selects every selectable node, button labels excepted', () => {
      const s = scene();
      expect(s.controller.handleKey('a', ctrl)).toBe(true);
      expect(ranges(s)).toEqual(['0-11', '0-11', undefined]);
      expect(s.controller.selectedText()).toBe('hello world\nsecond line');
    });

    it('clears on Escape, and only when there is something to clear', () => {
      const s = scene();
      expect(s.controller.handleKey('Escape', noKeyModifiers())).toBe(false);
      s.controller.handleKey('a', ctrl);
      expect(s.controller.handleKey('Escape', noKeyModifiers())).toBe(true);
      expect(s.controller.hasSelection).toBe(false);
    });

    it('ignores the same keys without the platform modifier', () => {
      const s = scene();
      s.controller.handleKey('a', ctrl);
      expect(s.controller.handleKey('c', noKeyModifiers())).toBe(false);
      expect(s.controller.handleKey('a', noKeyModifiers())).toBe(false);
      expect(s.copied).toEqual([]);
    });
  });

  describe('lifetime', () => {
    it('drops the selection when one of its nodes leaves the tree', () => {
      const s = scene();
      s.controller.handleKey('a', { ...noKeyModifiers(), ctrl: true });
      expect(s.controller.hasSelection).toBe(true);
      s.controller.handleNodeRemoved(s.second);
      expect(s.controller.hasSelection).toBe(false);
      expect(selectionRangeOf(s.first)).toBeUndefined();
    });

    it('ignores a node that was never part of it', () => {
      const s = scene();
      s.controller.handleKey('a', { ...noKeyModifiers(), ctrl: true });
      s.controller.handleNodeRemoved(s.label);
      expect(s.controller.hasSelection).toBe(true);
    });
  });
});
