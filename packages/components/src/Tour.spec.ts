import { describe, expect, it, vi } from 'vitest';

import { BehaviorSubject, map } from 'rxjs';

import {
  Button,
  Column,
  defineMotion,
  linear,
  percent,
  provided,
  Row,
  ScrollView,
  Text,
  UiEnvironmentKeys,
  type UiChild,
  type UiNode
} from 'gesso-core';
import { createComponent, internalState, StartingInputs } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import {
  Tour,
  tourAnchor,
  tourTarget,
  toursChanged,
  toursUnder,
  type TourCardWidth,
  type TourProps,
  type TourSide
} from './Tour';

/**
 * A 400 by 300 screen with two buttons to point at, the first at 20, 20
 * and 100 by 40, the second at 20, 200; and a tour of three steps, the
 * last pointing at nothing.
 */
function mount(props: Partial<TourProps> = {}, moment?: Record<string, Record<string, unknown>>) {
  const first = tourTarget();
  const second = tourTarget();
  const pressed: string[] = [];
  const screen = Column(
    { width: 400, height: 300, padding: 20, gap: 140 },
    Button({ ref: first.ref, width: 100, height: 40, text: 'Compose', onClick: () => pressed.push('compose') }),
    Button({ ref: second.ref, width: 100, height: 40, text: 'Archive', onClick: () => pressed.push('archive') }),
    createComponent(Tour, {
      steps: [
        { target: first, title: 'Write a message', body: 'Start one here.' },
        { target: second, title: 'Clear it away', side: 'top' },
        { title: 'That is all' }
      ],
      ...props
    })
  );
  const ui = renderTest(
    moment === undefined ? screen : createComponent(StartingInputs, { of: moment, children: screen }),
    { width: 400, height: 300 }
  );
  ui.frame();
  return { ui, pressed };
}

/** The box laid over the target, whose shadow is the dim. */
const holeOf = (nodes: readonly UiNode[]) =>
  nodes.find(node => Array.isArray(node.properties.get('boxShadows')) && node.properties.get('hitTestable') === false)!;

describe('Tour', () => {
  it('lights the first target, with room around it, and opens its card beside it', () => {
    const { ui } = mount();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 12, width: 116, height: 56 });
    const card = ui.getLayout(ui.getByRole('dialog', { name: 'Write a message' }));
    expect(card.y).toBe(20 + 40 + 8 + 8);
    expect(ui.getByText('1 of 3')).toBeDefined();
  });

  it('opens its card on the first of a step’s sides it fits on whole', () => {
    // A 240-high target in a 300-high screen: no room for the card below or above it, and plenty after it.
    const draw = (side: TourSide | readonly TourSide[]) => {
      const tall = tourTarget();
      const ui = renderTest(
        Column(
          { width: 640, height: 300, padding: 30 },
          Button({ ref: tall.ref, width: 100, height: 240, text: 'Filters' }),
          createComponent(Tour, {
            steps: [{ target: tall, title: 'Narrow it down', body: 'Pick what you want to see.', side }]
          })
        ),
        { width: 640, height: 300 }
      );
      ui.frame();
      return ui.getLayout(ui.getByRole('dialog', { name: 'Narrow it down' }));
    };
    // Below, then above, then after: after it, past its right edge and its room.
    expect(draw(['bottom', 'top', 'end', 'start']).x).toBeGreaterThanOrEqual(30 + 100 + 8);
    // One side, as before: below it, cut to the room there.
    expect(draw('bottom').y).toBeGreaterThanOrEqual(30 + 240);
  });

  it('takes a step’s own room around its target in place of the tour’s', () => {
    const first = tourTarget();
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose' }),
        createComponent(Tour, { steps: [{ target: first, title: 'The bar', padding: 0 }] })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 20, y: 20, width: 100, height: 40 });
  });

  it('takes a press on the dim and passes one in the hole to the target', () => {
    const { ui, pressed } = mount();
    const press = (x: number, y: number) => {
      ui.fireEvent.pointerDown(x, y);
      ui.fireEvent.pointerUp(x, y);
      ui.frame();
    };
    // The second button, dimmed.
    press(70, 220);
    expect(pressed).toEqual([]);
    // The first, in the hole.
    press(70, 40);
    expect(pressed).toEqual(['compose']);
  });

  it('steps on to the next target and back, centres a step with none, and finishes with Done', () => {
    const asked: (number | null)[] = [];
    const { ui } = mount({ defaultStep: 0, onStepChange: step => asked.push(step) });
    const dim = holeOf(ui.allNodes());
    let time = 1000;
    const settle = () => {
      for (let i = 0; i < 30; i++) {
        time += 16;
        ui.frame(time);
      }
    };
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    ui.frame(time);
    time += 100;
    ui.frame(time);
    // The same dim, gliding: not made again, so it does not fade out and back in, and part way there.
    expect(holeOf(ui.allNodes())).toBe(dim);
    const partWay = ui.getLayout(dim).y;
    expect(partWay).toBeGreaterThan(20 - 8);
    expect(partWay).toBeLessThan(200 - 8);
    settle();
    expect(ui.getLayout(dim)).toEqual({ x: 12, y: 200 - 8, width: 116, height: 56 });
    // Opened above the target, as the step asks.
    const card = ui.getLayout(ui.getByRole('dialog', { name: 'Clear it away' }));
    expect(card.y + card.height).toBe(200 - 8 - 8);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Back' }));
    settle();
    expect(ui.queryByRole('dialog', { name: 'Write a message' })).not.toBeNull();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    settle();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    settle();
    const last = ui.getLayout(ui.getByRole('dialog', { name: 'That is all' }));
    expect(last.x).toBe((400 - 280) / 2);
    // Still the one dim, its hole shrunk to a point in the middle of the last target.
    expect(holeOf(ui.allNodes())).toBe(dim);
    expect(ui.getLayout(dim)).toEqual({ x: 20 + 50, y: 200 + 20, width: 0, height: 0 });

    ui.fireEvent.click(ui.getByRole('button', { name: 'Done' }));
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(asked).toEqual([1, 0, 1, 2, null]);
  });

  it('keeps the keyboard in the card, and lets it go to the target when it is not modal', async () => {
    const modal = mount();
    const compose = modal.ui.getByRole('button', { name: 'Compose' });
    modal.ui.fireEvent.focus(compose);
    modal.ui.frame();
    // Refused: the keyboard stays in the card.
    expect(compose).not.toHaveFocus();

    const free = mount({ modal: false });
    // The card takes the keyboard on the turn after it opens.
    await new Promise(done => setTimeout(done, 0));
    free.ui.frame();
    expect(free.ui.getByRole('dialog', { name: 'Write a message' })).toHaveFocus();
    const target = free.ui.getByRole('button', { name: 'Compose' });
    free.ui.fireEvent.focus(target);
    free.ui.frame();
    expect(target).toHaveFocus();
    // A press outside the hole is still the dim's.
    free.ui.fireEvent.pointerDown(70, 220);
    free.ui.fireEvent.pointerUp(70, 220);
    free.ui.frame();
    expect(free.pressed).toEqual([]);
  });

  it('gives Next the keyboard on each step, so Enter goes on and ends the tour only at its last', async () => {
    const { ui } = mount({});
    const turn = async () => {
      for (let i = 0; i < 2; i++) {
        ui.frame();
        await new Promise(done => setTimeout(done, 0));
      }
      ui.frame();
    };
    await turn();
    expect(ui.getByRole('button', { name: 'Next' })).toHaveFocus();
    ui.fireEvent.keyDown('Enter');
    await turn();
    expect(ui.getByText('2 of 3')).toBeDefined();
    expect(ui.getByRole('button', { name: 'Next' })).toHaveFocus();
    ui.fireEvent.keyDown('Enter');
    await turn();
    expect(ui.getByRole('button', { name: 'Done' })).toHaveFocus();
    ui.fireEvent.keyDown('Enter');
    await turn();
    expect(ui.queryByRole('dialog')).toBeNull();
  });

  it('when not modal, gives the keyboard back to where the person was working if the next step points there', async () => {
    const field = tourTarget();
    const other = tourTarget();
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20, gap: 140 },
        Button({ ref: field.ref, width: 100, height: 40, text: 'Compose' }),
        Button({ ref: other.ref, width: 100, height: 40, text: 'Archive' }),
        createComponent(Tour, {
          modal: false,
          steps: [
            { target: field, title: 'Type one' },
            { target: field, title: 'Type another' },
            { target: field, title: 'And a third' },
            { target: other, title: 'Somewhere else' },
            { target: field, title: 'Back to typing' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    // A frame to draw the step's card, and the turn after, when the keyboard is given.
    const turn = async () => {
      for (let i = 0; i < 2; i++) {
        ui.frame();
        await new Promise(done => setTimeout(done, 0));
      }
      ui.frame();
    };
    await turn();
    const compose = ui.getByRole('button', { name: 'Compose' });
    ui.fireEvent.focus(compose);
    ui.frame();
    // Next pressed with the pointer, which focuses it on the way.
    const next = ui.getByRole('button', { name: 'Next' });
    ui.fireEvent.pointerDown(ui.getLayout(next).x + 4, ui.getLayout(next).y + 4);
    ui.fireEvent.pointerUp(ui.getLayout(next).x + 4, ui.getLayout(next).y + 4);
    await turn();
    expect(ui.getByRole('dialog', { name: 'Type another' })).toBeDefined();
    expect(compose).toHaveFocus();
    // Next pressed from the keyboard: Tab to it, then Enter.
    ui.fireEvent.focus(ui.getByRole('button', { name: 'Next' }));
    ui.fireEvent.keyDown('Enter');
    await turn();
    expect(ui.getByRole('dialog', { name: 'And a third' })).toBeDefined();
    expect(compose).toHaveFocus();
    // A step that points elsewhere: the card has it, so Next can be reached.
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    await turn();
    expect(ui.getByRole('dialog', { name: 'Somewhere else' })).toHaveFocus();
    // And the one after, back at the field, returns there.
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    await turn();
    expect(compose).toHaveFocus();
  });

  it('draws nothing while paused, for an app’s own modal over it, and shows the same step again after', () => {
    const paused = new BehaviorSubject(false);
    const entered: number[] = [];
    const first = tourTarget();
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose' }),
        createComponent(Tour, {
          paused,
          steps: [
            { target: first, title: 'Write a message', onEnter: ({ at }) => entered.push(at) },
            { title: 'That is all' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.queryByRole('dialog', { name: 'Write a message' })).not.toBeNull();
    paused.next(true);
    ui.frame();
    // No card and no dim: what the app opens is not under them.
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(holeOf(ui.allNodes())).toBeUndefined();
    paused.next(false);
    ui.frame();
    expect(ui.queryByRole('dialog', { name: 'Write a message' })).not.toBeNull();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 12, width: 116, height: 56 });
    // The same step, entered once.
    expect(entered).toEqual([0]);
  });

  it('closes on Escape', () => {
    const { ui } = mount();
    // The card has the keyboard while it is open.
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(holeOf(ui.allNodes())).toBeUndefined();
  });

  it('closes on its End tour button at any step', () => {
    const { ui } = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'End tour' }));
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(holeOf(ui.allNodes())).toBeUndefined();
  });

  it('is drawn at a later step as a moment of the screen', () => {
    const { ui } = mount({}, { Tour: { step: 1 } });
    expect(ui.getByRole('dialog', { name: 'Clear it away' })).toBeDefined();
    expect(ui.getByText('2 of 3')).toBeDefined();
  });

  it('is not shown at all with no step', () => {
    const { ui } = mount({ defaultStep: null });
    expect(ui.queryByRole('dialog')).toBeNull();
  });
});

describe('Tour with named anchors', () => {
  /** A toolbar drawn by a component of its own, its buttons named for a tour with no ref passed down. */
  function Toolbar(): UiChild {
    return Column(
      { gap: 140 },
      Button({ width: 100, height: 40, text: 'Compose', modifiers: [tourAnchor('compose')] }),
      Button({ width: 100, height: 40, text: 'Archive', modifiers: [tourAnchor('archive')] })
    );
  }
  const steps = [
    { target: 'compose', title: 'Write a message' },
    { target: 'archive', title: 'Clear it away' }
  ];

  it('points at an element named inside another component', () => {
    const ui = renderTest(
      Column({ width: 400, height: 300, padding: 20 }, createComponent(Toolbar, {}), createComponent(Tour, { steps })),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 12, width: 116, height: 56 });
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    for (let i = 0, time = 1000; i < 40; i++) ui.frame((time += 16));
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 200 - 8, width: 116, height: 56 });
  });

  it('takes the holder of a name in its own copy of a screen drawn twice', () => {
    const copy = (step: number) =>
      Column(
        { width: 200, height: 300, padding: 20 },
        createComponent(Toolbar, {}),
        createComponent(StartingInputs, { of: { Tour: { step } }, children: createComponent(Tour, { steps }) })
      );
    const ui = renderTest(Row({ width: 400, height: 300 }, copy(0), copy(1)), { width: 400, height: 300 });
    ui.frame();
    const holes = ui
      .allNodes()
      .filter(node => Array.isArray(node.properties.get('boxShadows')) && node.properties.get('hitTestable') === false)
      .map(node => ui.getLayout(node));
    expect(holes).toContainEqual({ x: 12, y: 12, width: 116, height: 56 });
    expect(holes).toContainEqual({ x: 212, y: 200 - 8, width: 116, height: 56 });
  });

  it('waits for a named element that is not drawn yet', () => {
    const shown = internalState(false);
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        shown.pipe(
          map(on =>
            on ? [Button({ width: 100, height: 40, text: 'Compose', modifiers: [tourAnchor('compose')] })] : []
          )
        ),
        createComponent(Tour, { steps: [{ target: 'compose', title: 'Write a message' }] })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    shown.value = true;
    ui.frame();
    ui.frame();
    expect(ui.queryByRole('dialog', { name: 'Write a message' })).not.toBeNull();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 12, width: 116, height: 56 });
  });

  it('waits for a slow target as long as anchorTimeout, saying so, then skips its step the way the tour went', () => {
    vi.useFakeTimers();
    try {
      waitsForASlowTarget();
    } finally {
      vi.useRealTimers();
    }
  });

  function waitsForASlowTarget() {
    const shown = internalState(false);
    const step = new BehaviorSubject<number | null>(0);
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        shown.pipe(
          map(on =>
            on ? [Button({ width: 100, height: 40, text: 'Compose', modifiers: [tourAnchor('compose')] })] : []
          )
        ),
        createComponent(Tour, {
          anchorTimeout: 2000,
          step,
          onStepChange: (to: number | null) => step.next(to),
          steps: [
            { title: 'Start here' },
            { target: 'compose', title: 'Write a message', body: 'Start one here.' },
            { title: 'That is all' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    let time = 1000;
    const wait = (ms: number) => {
      for (const end = time + ms; time < end;) {
        vi.advanceTimersByTime(16);
        ui.frame((time += 16));
      }
    };
    ui.frame(time);
    step.next(1);
    wait(100);
    // Waiting: the step's card in the middle, saying so, in place of its body.
    expect(ui.queryByRole('dialog', { name: 'Write a message' })).not.toBeNull();
    expect(ui.queryByText('Loading…')).not.toBeNull();
    expect(ui.queryByText('Start one here.')).toBeNull();
    // Not drawn in time: on to the next step.
    wait(2000);
    expect(step.value).toBe(2);
    // Back from there, it is skipped back, the way the tour went.
    step.next(1);
    wait(2100);
    expect(step.value).toBe(0);
    // Drawn while it waits: the step shows its target, and is not skipped.
    step.next(1);
    wait(500);
    shown.value = true;
    wait(2000);
    expect(step.value).toBe(1);
    expect(ui.queryByText('Start one here.')).not.toBeNull();
    expect(ui.getLayout(holeOf(ui.allNodes()))).toEqual({ x: 12, y: 12, width: 116, height: 56 });
  }

  it('reports a step with an onEnter, and moves as the design says when given a motion', () => {
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ width: 100, height: 40, text: 'Compose', modifiers: [tourAnchor('compose')] }),
        createComponent(Tour, {
          motion: {
            glide: { duration: 300, easing: 'emphasized' },
            card: { duration: 160 },
            cardFrom: { opacity: 0, y: 4 }
          },
          steps: [
            { target: 'compose', title: 'Write a message' },
            { target: 'later', title: 'Opened by the step', onEnter: () => undefined }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    let root: UiNode = ui.getByRole('button', { name: 'Compose' });
    while (root.parent !== null) root = root.parent;
    const [tour] = toursUnder(root);
    expect(tour!.steps[0]!.enters).toBeUndefined();
    expect(tour!.steps[1]!.enters).toBe(true);
    // What it was given, and Gesso's own for what it was not.
    expect(tour!.motion).toEqual({
      glide: { duration: 300, easing: 'emphasized' },
      dim: { duration: 'slow', easing: 'decelerate' },
      card: { duration: 160 }
    });
  });

  it('reports its steps and their targets to a design tool, and says when it comes', () => {
    let heard = 0;
    const listening = toursChanged.subscribe(() => heard++);
    const first = tourTarget();
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose', modifiers: [tourAnchor('compose')] }),
        createComponent(Tour, {
          padding: 6,
          steps: [
            { target: 'compose', title: 'Write a message', body: 'Start one here.', side: 'top' },
            { target: first, title: 'Again', padding: 0 },
            { title: 'That is all' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    const compose = ui.getByRole('button', { name: 'Compose' });
    let root: UiNode = compose;
    while (root.parent !== null) root = root.parent;
    const [tour] = toursUnder(root);
    expect(heard).toBeGreaterThan(0);
    expect(tour!.step).toBe(0);
    expect(tour!.steps).toEqual([
      {
        title: 'Write a message',
        body: 'Start one here.',
        anchor: 'compose',
        side: 'top',
        padding: 6,
        blocks: 'outside',
        advance: 'next'
      },
      { title: 'Again', anchor: null, side: 'bottom', padding: 0, blocks: 'outside', advance: 'next' },
      { title: 'That is all', side: 'bottom', padding: 6, blocks: 'outside', advance: 'next' }
    ]);
    // How it moves, by the names it is played with: a handoff writes these.
    expect(tour!.motion).toEqual({
      glide: { duration: 'normal', easing: 'standard' },
      dim: { duration: 'slow', easing: 'decelerate' },
      card: { duration: 'fast', easing: 'decelerate' }
    });
    expect(tour!.target(0)).toBe(compose);
    expect(tour!.target(1)).toBe(compose);
    expect(tour!.target(2)).toBeNull();
    let top: UiNode = tour!.node;
    while (top.parent !== null) top = top.parent;
    expect(top).toBe(root);
    expect(tour!.card()).toBe(ui.getByRole('dialog', { name: 'Write a message' }));
    listening.unsubscribe();
  });
});

describe('Tour’s dim', () => {
  const press = (ui: ReturnType<typeof mount>['ui'], x: number, y: number) => {
    ui.fireEvent.pointerDown(x, y);
    ui.fireEvent.pointerUp(x, y);
    ui.frame();
  };

  it('takes presses on the target too when it blocks all, and none when it blocks none', () => {
    const all = mount({ blocks: 'all' });
    press(all.ui, 70, 40);
    press(all.ui, 70, 220);
    expect(all.pressed).toEqual([]);
    const none = mount({ blocks: 'none' });
    press(none.ui, 70, 40);
    press(none.ui, 70, 220);
    expect(none.pressed).toEqual(['compose', 'archive']);
  });

  it('takes a step’s own blocks in place of the tour’s', () => {
    const first = tourTarget();
    const pressed: string[] = [];
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose', onClick: () => pressed.push('compose') }),
        createComponent(Tour, { blocks: 'all', steps: [{ target: first, title: 'Try it', blocks: 'outside' }] })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    press(ui, 70, 40);
    expect(pressed).toEqual(['compose']);
  });

  it('rounds its hole by the step’s radius, else the tour’s, and dims in the colour given', () => {
    const { ui } = mount({ radius: 12, dim: 'rgba(0, 0, 0, 0.7)' });
    const hole = holeOf(ui.allNodes());
    expect(hole.properties.get('borderRadius')).toBe(12);
    expect((hole.properties.get('boxShadows') as { color: unknown }[])[0]!.color).toBe('rgba(0, 0, 0, 0.7)');
    const round = tourTarget();
    const second = renderTest(
      Column(
        { width: 400, height: 300, padding: 20 },
        Button({ ref: round.ref, width: 100, height: 40, text: 'Chip' }),
        createComponent(Tour, { radius: 12, steps: [{ target: round, title: 'A chip', radius: 999 }] })
      ),
      { width: 400, height: 300 }
    );
    second.frame();
    expect(holeOf(second.allNodes()).properties.get('borderRadius')).toBe(999);
  });

  it('is modal but for its target, so an outline of what can be reached leaves out the page under the dim', () => {
    const { ui } = mount();
    const card = ui.getByRole('dialog', { name: 'Write a message' });
    expect(card.properties.get('states')).toEqual(['modal']);
    expect(card.properties.get('controls')).toBe(ui.getByRole('button', { name: 'Compose' }));
    const all = mount({ blocks: 'all' }).ui.getByRole('dialog', { name: 'Write a message' });
    expect(all.properties.get('controls')).toBeNull();
    const none = mount({ blocks: 'none' }).ui.getByRole('dialog', { name: 'Write a message' });
    expect(none.properties.get('states')).toEqual([]);
  });
});

describe('Tour’s ways on', () => {
  it('moves on when the target of an action step is pressed, with no Next on its card', () => {
    const asked: (number | null)[] = [];
    const first = tourTarget();
    const second = tourTarget();
    const done: string[] = [];
    const flow = renderTest(
      Column(
        { width: 400, height: 300, padding: 20, gap: 140 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Fire', onClick: () => done.push('fire') }),
        Button({ ref: second.ref, width: 100, height: 40, text: 'Flower', onClick: () => done.push('flower') }),
        createComponent(Tour, {
          onStepChange: step => asked.push(step),
          steps: [
            { target: first, title: 'Try one', advance: 'action' },
            { target: second, title: 'Now narrow further', advance: 'both' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    flow.frame();
    expect(flow.queryByRole('button', { name: 'Next' })).toBeNull();
    flow.fireEvent.click(flow.getByRole('button', { name: 'Fire' }));
    flow.frame();
    // The target acted on the press first, then the tour moved on.
    expect(done).toEqual(['fire']);
    expect(asked.at(-1)).toBe(1);
    // Both: Done is on the card, and the target ends it too.
    expect(flow.getByRole('button', { name: 'Done' })).toBeDefined();
    flow.fireEvent.click(flow.getByRole('button', { name: 'Flower' }));
    flow.frame();
    expect(done).toEqual(['fire', 'flower']);
    expect(asked.at(-1)).toBeNull();
  });

  it('does not move on for a press on the target of a step done with Next', () => {
    const asked: (number | null)[] = [];
    const { ui, pressed } = mount({ onStepChange: step => asked.push(step) });
    ui.fireEvent.click(ui.getByRole('button', { name: 'Compose' }));
    ui.frame();
    expect(pressed).toEqual(['compose']);
    expect(asked).toEqual([]);
  });

  it('opens what a step needs as it enters and closes it as it leaves', () => {
    const open = internalState(false);
    const calls: string[] = [];
    const first = tourTarget();
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20, gap: 20 },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Filters' }),
        open.pipe(
          map(on => (on ? [Button({ width: 100, height: 40, text: 'Price', modifiers: [tourAnchor('price')] })] : []))
        ),
        createComponent(Tour, {
          steps: [
            { target: first, title: 'Filters' },
            {
              target: 'price',
              title: 'Price',
              onEnter: step => {
                calls.push(`enter ${step.at} of ${step.count}`);
                open.value = true;
              },
              onLeave: () => {
                calls.push('leave');
                open.value = false;
              }
            }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(calls).toEqual([]);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    for (let i = 0, time = 1000; i < 40; i++) ui.frame((time += 16));
    expect(calls).toEqual(['enter 1 of 2']);
    expect(ui.getByRole('dialog', { name: 'Price' })).toBeDefined();
    const price = ui.getByRole('button', { name: 'Price' });
    expect(ui.getLayout(holeOf(ui.allNodes())).y).toBe(ui.getLayout(price).y - 8);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Done' }));
    ui.frame();
    expect(calls).toEqual(['enter 1 of 2', 'leave']);
    expect(ui.queryByRole('button', { name: 'Price' })).toBeNull();
  });

  it('runs the hook of the step it starts at, as a board draws a later step', () => {
    const calls: string[] = [];
    const first = tourTarget();
    const ui = renderTest(
      createComponent(StartingInputs, {
        of: { Tour: { step: 1 } },
        children: Column(
          { width: 400, height: 300, padding: 20 },
          Button({ ref: first.ref, width: 100, height: 40, text: 'Filters' }),
          createComponent(Tour, {
            steps: [
              { target: first, title: 'Filters' },
              { target: first, title: 'Again', onEnter: () => calls.push('enter') }
            ]
          })
        )
      }),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(calls).toEqual(['enter']);
  });
});

describe('Tour’s card', () => {
  /** The arrow: the turned square under the card. */
  const arrowOf = (nodes: readonly UiNode[]) =>
    nodes.find(
      node => (node.properties.get('transform') as { rotation?: number } | undefined)?.rotation === Math.PI / 4
    );

  it('glides with the hole from one target to the next', () => {
    const { ui } = mount();
    let time = 1000;
    const before = ui.getLayout(ui.getByRole('dialog', { name: 'Write a message' })).y;
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    ui.frame(time);
    time += 100;
    ui.frame(time);
    const card = ui.getLayout(ui.getByRole('dialog', { name: 'Clear it away' }));
    const hole = ui.getLayout(holeOf(ui.allNodes()));
    // Part way, and above the hole, as the second step asks, wherever the hole is now.
    expect(hole.y).toBeGreaterThan(12);
    expect(hole.y).toBeLessThan(200 - 8);
    expect(card.y + card.height).toBe(hole.y - 8);
    expect(card.y).not.toBe(before);
  });

  it('glides from where the hole was to where the next target is, when that target moves as its step opens', () => {
    // As HighGuide's brand row reflows once a filter is applied: the next step's chip is drawn, then moves.
    const first = tourTarget();
    const second = tourTarget();
    const above = new BehaviorSubject(140);
    const designed = defineMotion({ durations: { slow: 1000 }, easings: { standard: linear } });
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20, provide: [provided(UiEnvironmentKeys.motion, designed)] },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose' }),
        Column({ height: above }),
        Button({ ref: second.ref, width: 100, height: 40, text: 'Archive' }),
        createComponent(Tour, {
          motion: { glide: { duration: 'slow', easing: 'standard' } },
          steps: [
            { target: first, title: 'Write a message' },
            { target: second, title: 'Clear it away', onEnter: () => above.next(40) }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    let time = 1000;
    for (let i = 0; i < 100; i++) ui.frame((time += 16));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    ui.frame((time += 16));
    // Archive moved from 200 to 100 as the step opened; the hole starts where it was, around Compose.
    expect(ui.getLayout(ui.getByRole('button', { name: 'Archive' })).y).toBe(100);
    expect(ui.getLayout(holeOf(ui.allNodes())).y).toBeCloseTo(12, -1);
    for (let i = 0; i < 31; i++) ui.frame((time += 16));
    // Half a second into a second's even glide from 12 to 92: about halfway.
    const y = ui.getLayout(holeOf(ui.allNodes())).y;
    expect(y).toBeGreaterThan(40);
    expect(y).toBeLessThan(65);
    for (let i = 0; i < 60; i++) ui.frame((time += 16));
    expect(ui.getLayout(holeOf(ui.allNodes())).y).toBe(92);
    // Anchored to the target once there, so it follows it.
    above.next(90);
    ui.frame((time += 16));
    expect(ui.getLayout(holeOf(ui.allNodes())).y).toBe(142);
  });

  it('points an arrow at the target from the edge that faces it', () => {
    const { ui } = mount({ arrow: true });
    ui.frame();
    const card = ui.getLayout(ui.getByRole('dialog', { name: 'Write a message' }));
    const arrow = arrowOf(ui.allNodes())!;
    const box = ui.getLayout(arrow);
    // On the card's top edge, half out of it, under the middle of the target (20 + 100 / 2).
    expect(box.y).toBe(card.y - 6);
    expect(box.x + 6).toBe(70);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    for (let i = 0, time = 1000; i < 40; i++) ui.frame((time += 16));
    const above = ui.getLayout(ui.getByRole('dialog', { name: 'Clear it away' }));
    expect(ui.getLayout(arrowOf(ui.allNodes())!).y).toBe(above.y + above.height - 6);
    // None for a step with no target.
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    for (let i = 0, time = 2000; i < 40; i++) ui.frame((time += 16));
    expect(arrowOf(ui.allNodes())).toBeUndefined();
  });

  it('moves its arrow with the hole when the card stays where it is, held at the screen’s edge', () => {
    const ui = renderTest(
      Row(
        { width: 400, height: 300, padding: 20, gap: 20, y: 'start' },
        Button({ width: 60, height: 40, text: 'Fire', modifiers: [tourAnchor('fire')] }),
        Button({ width: 60, height: 40, text: 'Care', modifiers: [tourAnchor('care')] }),
        createComponent(Tour, {
          arrow: true,
          cardWidth: 400,
          steps: [
            { target: 'fire', title: 'Fire' },
            { target: 'care', title: 'Care' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    const middle = (name: string) => {
      const box = ui.getLayout(ui.getByRole('button', { name }));
      return box.x + box.width / 2;
    };
    const card = ui.getLayout(ui.getByRole('dialog', { name: 'Fire' }));
    expect(ui.getLayout(arrowOf(ui.allNodes())!).x + 6).toBe(middle('Fire'));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    for (let i = 0, time = 1000; i < 120; i++) ui.frame((time += 16));
    expect(ui.getLayout(ui.getByRole('dialog', { name: 'Care' })).x).toBe(card.x);
    // Within the half point the arrow is left alone for, so a hole still settling does not move it every frame.
    expect(ui.getLayout(arrowOf(ui.allNodes())!).x + 6).toBeCloseTo(middle('Care'), 0);
  });

  it('glides in the motion where it is drawn, and brings each step’s card in again', () => {
    const first = tourTarget();
    const second = tourTarget();
    // A design's own motion, provided below the runtime's root as a project's theme is: slow is a second, and
    // standard is even.
    const designed = defineMotion({ durations: { slow: 1000 }, easings: { standard: linear } });
    const ui = renderTest(
      Column(
        { width: 400, height: 300, padding: 20, gap: 140, provide: [provided(UiEnvironmentKeys.motion, designed)] },
        Button({ ref: first.ref, width: 100, height: 40, text: 'Compose' }),
        Button({ ref: second.ref, width: 100, height: 40, text: 'Archive' }),
        createComponent(Tour, {
          motion: { glide: { duration: 'slow', easing: 'standard' }, card: { duration: 'slow', easing: 'standard' } },
          steps: [
            { target: first, title: 'Write a message' },
            { target: second, title: 'Clear it away' }
          ]
        })
      ),
      { width: 400, height: 300 }
    );
    let time = 1000;
    for (let i = 0; i < 100; i++) ui.frame((time += 16));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next' }));
    ui.frame((time += 16));
    const cardIn = ui.getByRole('dialog', { name: 'Clear it away' }).firstChild!;
    expect(cardIn.properties.get('opacity')).toBeLessThan(0.2);
    for (let i = 0; i < 31; i++) ui.frame((time += 16));
    // Half a second into a second's even glide from 12 to 192: about halfway.
    const y = ui.getLayout(holeOf(ui.allNodes())).y;
    expect(y).toBeGreaterThan(80);
    expect(y).toBeLessThan(125);
  });

  it('scrolls a step’s target into view, with its room around it', () => {
    // A row of pills scrolled sideways, the last half past the screen's edge, as HighGuide's tag groups at a phone.
    const ui = renderTest(
      Column(
        { width: 390, height: 300 },
        ScrollView(
          { direction: 'horizontal', width: 390, height: 60 },
          Row(
            { gap: 12, padding: 8 },
            Button({ width: 160, height: 40, text: 'Flower' }),
            Button({ width: 160, height: 40, text: 'Vape' }),
            Button({ width: 95, height: 40, text: 'Hardware', modifiers: [tourAnchor('hardware')] })
          )
        ),
        createComponent(Tour, { steps: [{ target: 'hardware', title: 'Pick one' }] })
      ),
      { width: 390, height: 300 }
    );
    for (let i = 0, time = 1000; i < 40; i++) ui.frame((time += 16));
    // Laid out from 352 to 447 in the row: scrolled so its right edge and the 8 of room around it meet the screen's.
    const row = ui.allNodes().find(node => node.type === 'scroll-view')!;
    expect(row.properties.get('scrollX')).toBe(447 + 8 - 390);
  });

  it('sizes a card given a least and a most to its words, between the two, and never past the screen', () => {
    const sized = (title: string, body: string, width = 400) => {
      const target = tourTarget();
      const ui = renderTest(
        Column(
          { width, height: 300, padding: 20 },
          Button({ ref: target.ref, width: 100, height: 40, text: 'Compose' }),
          createComponent(Tour, { cardWidth: { min: 220, max: 320 }, steps: [{ target, title, body }] })
        ),
        { width, height: 300 }
      );
      ui.frame();
      return ui.getLayout(ui.getByRole('dialog', { name: title })).width;
    };
    expect(sized('Hi', 'Short.')).toBe(220);
    const between = sized('Hi', 'Twenty-four letters long.');
    expect(between).toBeGreaterThan(220);
    expect(between).toBeLessThan(320);
    const long = 'A great deal more to say about this one, which goes on for long enough to need several lines.';
    expect(sized('Write a message', long)).toBe(320);
    expect(sized('Write a message', long, 260)).toBe(260);
  });

  it('follows a width given later, and keeps the card its inset clear of the screen’s edges', () => {
    // As a design passes its phone's width once the screen has one: the first value is not the last.
    const width = new BehaviorSubject<TourCardWidth>({ min: 220, max: 320 });
    const target = tourTarget();
    const long = 'A great deal more to say about this one, which goes on for long enough to need several lines.';
    const ui = renderTest(
      Column(
        { width: 390, height: 300, padding: 20 },
        Button({ ref: target.ref, width: 100, height: 40, text: 'Compose' }),
        createComponent(Tour, {
          cardWidth: width,
          cardInset: 16,
          steps: [{ target, title: 'Write a message', body: long }]
        })
      ),
      { width: 390, height: 300 }
    );
    ui.frame();
    const dialog = () => ui.getByRole('dialog', { name: 'Write a message' });
    expect(ui.getLayout(dialog()).width).toBe(320);
    width.next({ min: 220, max: 400 });
    ui.frame();
    // The most it is given, held to the screen less 16 each side.
    expect(ui.getLayout(dialog()).width).toBe(358);
    const placed = ui.getVisibleBox(dialog());
    expect(placed.x).toBeGreaterThanOrEqual(16 - 0.5);
    expect(placed.x + placed.width).toBeLessThanOrEqual(390 - 16 + 0.5);
  });

  it('draws a card of the design’s own, with the count as the design words it, and keeps its name and keyboard', () => {
    const { ui } = mount({
      cardWidth: 320,
      counter: (step, count) => `${step} / ${count}`,
      card: card =>
        Column(
          { width: percent(100), padding: 12, backgroundColor: 'surface' },
          Text({ text: card.title.toUpperCase() }),
          Text({ text: card.counter }),
          Button({ text: card.canNext ? 'Next ›' : '', onClick: card.next })
        )
    });
    const dialog = ui.getByRole('dialog', { name: 'Write a message' });
    expect(ui.getLayout(dialog).width).toBe(320);
    expect(ui.getByText('WRITE A MESSAGE')).toBeDefined();
    expect(ui.getByText('1 / 3')).toBeDefined();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Next ›' }));
    ui.frame();
    expect(ui.getByText('2 / 3')).toBeDefined();
    ui.fireEvent.focus(ui.getByRole('dialog', { name: 'Clear it away' }));
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
  });
});
