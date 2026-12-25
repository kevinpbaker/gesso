import { describe, expect, it } from 'vitest';

import { draggable, EditableText, transform, type DragOffset, type UiChild, type UiNode } from 'gesso-core';
import { BehaviorSubject, map } from 'rxjs';

import { Component } from '../Component';
import { controlled } from '../controlled';
import { Define, Input } from '../decorators';
import type { ComponentContext, Inputs } from '../FunctionComponent';
import { input } from '../Input';
import { InspectionService } from './InspectionService';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * A component asking what is under a point, as a design editor's canvas
 * does when a click picks a box instead of pressing it.
 */
describe('InspectionService', () => {
  it('names the nodes under a point, topmost first, and the line that wrote each', () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column padding={20}>
          <box width={200} height={100} backgroundColor="surface">
            <text text="Save" />
          </box>
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();

    const stack = inspection.nodesAt(30, 25);
    const report = inspection.inspect(stack[0]!);

    expect(stack.map(node => node.type).slice(0, 3)).toEqual(['text', 'box', 'column']);
    expect(report.type).toBe('text');
    expect(report.source?.fileName).toMatch(/InspectionService\.spec\.tsx$/);
    expect(report.owners[0]?.name).toBe('Canvas');
    // Outside it, the box is not there; the runtime's own root, also a box, is.
    expect(inspection.nodesAt(500, 500)).not.toContain(stack[1]);
    // Its box alone is the box the report has.
    expect(inspection.box(stack[1]!)).toEqual(inspection.inspect(stack[1]!).box);
    expect(inspection.box(stack[1]!)).toMatchObject({ x: 20, y: 20, width: 200, height: 100 });
  });

  it("says where a text's lines are drawn in its own box, where it is wider than its words", () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      // A label stretched across its card, as a web page's text is only as wide as its words.
      return (
        <column padding={20} gap={10}>
          <row>
            <text text="2 Media" />
          </row>
          <text text="2 Media" width={200} padding={8} />
          <text text="2 Media" width={200} padding={8} textAlign="center" />
          <box width={40} height={20} />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();

    const all: UiNode[] = [];
    const visit = (node: UiNode): void => {
      all.push(node);
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child);
      }
    };
    visit(mounted.runtime.debugRoot());
    const texts = all.filter(node => node.type === 'text');
    const [own, start, centered] = texts.map(node => inspection.textLines(node));
    const words = own![0]!.width;
    expect(words).toBeGreaterThan(0);
    expect(own).toEqual([{ text: '2 Media', x: 0, y: 0, width: words, height: own![0]!.height }]);
    expect(inspection.box(texts[0]!).width).toBeCloseTo(words, 3);
    // Stretched: the words keep their width, at the start of its content box or in its middle.
    expect(start![0]).toMatchObject({ x: 8, width: words });
    expect(centered![0]!.x).toBeCloseTo(8 + (184 - words) / 2, 3);
    // A node with no text has none.
    const box = all.find(node => node.type === 'box' && node.getProperty('width') === 40)!;
    expect(inspection.textLines(box)).toEqual([]);
  });

  it('tells where a node is seen under a scaled parent, and where it is laid out', () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      // A frame drawn at half its size, as a design tool fits one to its window.
      return (
        <column padding={20}>
          <column width={400} height={300} padding={40} transform={transform({ scaleX: 0.5, scaleY: 0.5 })}>
            <box width={200} height={100} backgroundColor="surface" />
          </column>
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();

    const box = inspection.nodesAt(50, 50).find(node => node.getProperty('width') === 200)!;

    expect(inspection.box(box)).toMatchObject({ x: 60, y: 60, width: 200, height: 100 });
    expect(inspection.screenBox(box)).toMatchObject({ x: 40, y: 40, width: 100, height: 50 });
  });

  it('lists only what is within a node, through the scale above it', () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      // Two frames on a board drawn at half its size, and a cover over the first, as a design tool's own.
      return (
        <column padding={20}>
          <box width={1000} height={300} transform={transform({ scaleX: 0.5, scaleY: 0.5 })}>
            <box key="first" position="absolute" left={0} top={0} width={400} height={300}>
              <box key="inFirst" width={200} height={100} />
            </box>
            <box key="second" position="absolute" left={500} top={0} width={400} height={300}>
              <box key="inSecond" width={200} height={100} />
            </box>
            <box key="cover" position="absolute" left={0} top={0} width={400} height={300} />
          </box>
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();

    const whole = inspection.nodesAt(40, 40);
    const [cover, , first] = whole;
    const second = first!.nextSibling!;
    expect(whole.length).toBeGreaterThan(3);
    expect(inspection.nodesAt(40, 40, { within: first! })).toEqual([first!.firstChild, first]);
    expect(inspection.nodesAt(40, 40, { within: second })).toEqual([]);
    expect(inspection.nodesAt(40, 40, { within: cover! })).toEqual([cover]);
    // The second frame starts at 500 in the board, 250 on screen past the padding.
    expect(inspection.nodesAt(280, 40, { within: second })).toEqual([second.firstChild, second]);
  });

  it('says which rule sized each axis: a length, a flex share, a stretch or the content', () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column width={300}>
          <box key="stretched" height={20} />
          <box key="fixed" width={120} height={20} />
          <row key="bar" x="start">
            <box key="filling" flex={1} height={20} />
          </row>
          <row key="hugging" selfX="start">
            <box width={40} height={20} />
          </row>
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();
    const kids = (node: UiNode) => {
      const out: UiNode[] = [];
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        out.push(child);
      }
      return out;
    };
    const [stretched, fixed, bar, hugging] = kids(
      inspection.nodesAt(10, 10).find(node => node.getProperty('width') === 300)!
    );
    const width = (node: UiNode | null | undefined) => inspection.explain(node!)?.width.decidedBy;

    expect(width(stretched)).toBe('stretch');
    expect(width(fixed)).toBe('explicit');
    expect(width(bar!.firstChild)).toBe('flex');
    expect(width(hugging)).toBe('content');
    expect(inspection.explain(fixed!)?.height.decidedBy).toBe('explicit');
  });

  it('previews a value over the element’s own until the preview ends', () => {
    let inspection!: InspectionService;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column>
          <box width={200} height={100} padding={8} />
        </column>
      );
    }
    const mounted = mountRuntime(<Canvas />);
    mounted.frame();
    const box = inspection.nodesAt(10, 10).find(node => node.type === 'box' && node.getProperty('width') === 200)!;

    inspection.preview(box, 'width', 320);
    inspection.preview(box, 'padding', 24);
    mounted.frame();
    expect(inspection.inspect(box).box.width).toBe(320);
    expect(box.getProperty('padding')).toBe(24);

    inspection.endPreview(box, 'width');
    mounted.frame();
    expect(inspection.inspect(box).box.width).toBe(200);
    expect(box.getProperty('padding')).toBe(24);

    inspection.endPreview(box);
    mounted.frame();
    expect(box.getProperty('padding')).toBe(8);
  });

  it('previews a component’s inputs over its parent’s, live, until the preview ends', () => {
    let inspection!: InspectionService;
    let turn!: () => void;
    /** A field drawn with its error under it, and a switch that owns what it was started at. */
    function Field(
      inputs: Inputs<{
        label: string;
        error?: string;
        on?: boolean;
        defaultOn?: boolean;
        onChange?: (on: boolean) => void;
      }>
    ): UiChild {
      const on = controlled({
        component: 'Field',
        name: 'on',
        source: inputs.on,
        initial: inputs.defaultOn,
        fallback: false,
        onChange: inputs.onChange
      });
      turn = () => on.change(!on.current());
      return (
        <column>
          <text text={inputs.label} />
          <text text={inputs.error.pipe(map(error => error ?? ''))} />
          <text text={on.value.pipe(map(value => (value ? 'on' : 'off')))} />
        </column>
      );
    }
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column>
          <Field label="Email" on={true} />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();
    const texts = (): string[] => {
      const out: string[] = [];
      const visit = (node: UiNode): void => {
        if (node.type === 'text') {
          out.push(String(node.getProperty('text')));
        }
        for (let child = node.firstChild; child !== null; child = child.nextSibling) {
          visit(child);
        }
      };
      visit(mounted.runtime.debugRoot());
      return out;
    };
    const label = inspection.nodesAt(5, 5).find(node => node.type === 'text')!;
    const anchor = inspection.inspect(label).owners.find(owner => owner.name === 'Field')!.anchorId;
    expect(texts()).toEqual(['Email', '', 'on']);

    // A person turns it off; jumped to a state written on, it is on again.
    turn();
    mounted.frame();
    expect(texts()).toEqual(['Email', '', 'off']);
    inspection.previewInputs(anchor, { error: 'We couldn’t find that email.', on: true });
    mounted.frame();
    expect(texts()).toEqual(['Email', 'We couldn’t find that email.', 'on']);

    // Ended, it is as written: no error, and on, as the parent passed it.
    turn();
    mounted.frame();
    inspection.endInputPreview(anchor);
    mounted.frame();
    expect(texts()).toEqual(['Email', '', 'on']);
  });

  it('gives what a parent supplied a component as it is: its data, its elements and its handlers', () => {
    let inspection!: InspectionService;
    const company = { name: 'Birch Retail', locations: 2 };
    const onPick = () => {};
    function Row(
      inputs: Inputs<{ company: { name: string; locations: number }; badge?: UiChild; onPick?: () => void }>
    ): UiChild {
      return (
        <row>
          <text text={inputs.company.pipe(map(each => each.name))} />
          {inputs.badge.pipe(map(badge => badge ?? []))}
        </row>
      );
    }
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column>
          <Row company={company} badge={<text text="New" />} onPick={onPick} />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();
    const text = inspection.nodesAt(5, 5).find(node => node.type === 'text')!;
    const owner = inspection.inspect(text).owners.find(each => each.name === 'Row')!;

    // The report, which another thread may read, has only what plain words can say.
    expect(owner.inputs).toEqual({ badge: { element: true } });
    const supplied = inspection.suppliedInputs(owner.anchorId);
    expect([...supplied.keys()]).toEqual(['company', 'badge', 'onPick']);
    expect(supplied.get('company')).toBe(company);
    expect(supplied.get('onPick')).toBe(onPick);
    expect(inspection.suppliedInputs('nowhere').size).toBe(0);
  });

  it('starts a live component again from inputs, which its parent takes back by passing something new', () => {
    let inspection!: InspectionService;
    let turn!: () => void;
    /** A sheet its screen opens and closes, with a switch in it that owns what it was started at. */
    function Sheet(
      inputs: Inputs<{ open?: boolean; on?: boolean; defaultOn?: boolean; onChange?: (on: boolean) => void }>
    ): UiChild {
      const on = controlled({
        component: 'Sheet',
        name: 'on',
        source: inputs.on,
        initial: inputs.defaultOn,
        fallback: false,
        onChange: inputs.onChange
      });
      turn = () => on.change(!on.current());
      return (
        <column>
          <text text={inputs.open.pipe(map(open => (open === true ? 'open' : 'closed')))} />
          <text text={on.value.pipe(map(value => (value ? 'on' : 'off')))} />
        </column>
      );
    }
    const open = new BehaviorSubject(false);
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column>
          <Sheet open={open} on={false} />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();
    const texts = (): string[] => {
      const out: string[] = [];
      const visit = (node: UiNode): void => {
        if (node.type === 'text') {
          out.push(String(node.getProperty('text')));
        }
        for (let child = node.firstChild; child !== null; child = child.nextSibling) {
          visit(child);
        }
      };
      visit(mounted.runtime.debugRoot());
      return out;
    };
    const first = inspection.nodesAt(5, 5).find(node => node.type === 'text')!;
    const anchor = inspection.inspect(first).owners.find(owner => owner.name === 'Sheet')!.anchorId;
    expect(texts()).toEqual(['closed', 'off']);

    // The next step: the same sheet, open, its switch on.
    inspection.startInputs(anchor, { open: true, on: true });
    mounted.frame();
    expect(texts()).toEqual(['open', 'on']);

    // The screen's own Close: its parent passes something new, and the sheet is the parent's again.
    // A preview would have held it open.
    open.next(false);
    mounted.frame();
    expect(texts()).toEqual(['closed', 'on']);

    // A person turns the switch off; a step that starts it on again turns it on.
    turn();
    mounted.frame();
    expect(texts()).toEqual(['closed', 'off']);
    inspection.startInputs(anchor, { open: true, on: true });
    mounted.frame();
    expect(texts()).toEqual(['open', 'on']);

    // A step that names only the switch hands the sheet back to its parent, which has it closed.
    inspection.startInputs(anchor, { on: true });
    mounted.frame();
    expect(texts()).toEqual(['closed', 'on']);

    // Null hands everything back: the switch as the parent wrote it.
    inspection.startInputs(anchor, null);
    mounted.frame();
    expect(texts()).toEqual(['closed', 'off']);
  });

  it('gives a class component back its own default for an input its parent leaves out', () => {
    let inspection!: InspectionService;
    @Define('badge')
    class Badge extends Component {
      @Input() tone = input('neutral');
      override render(): UiChild {
        return <text text={this.tone} />;
      }
    }
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column>
          <Badge />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();
    const text = inspection.nodesAt(5, 5).find(node => node.type === 'text')!;
    const anchor = inspection.inspect(text).owners.find(owner => owner.name === 'badge')!.anchorId;

    inspection.previewInputs(anchor, { tone: 'danger' });
    mounted.frame();
    expect(text.getProperty('text')).toBe('danger');
    inspection.endInputPreview(anchor);
    mounted.frame();
    expect(text.getProperty('text')).toBe('neutral');
  });

  it('presses a node with no record of its own, and types into a field, as a person would', () => {
    let inspection!: InspectionService;
    const pressed: string[] = [];
    const typed: string[] = [];
    let row!: UiNode;
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      // A list's row, pressable and not a control, inside a frame that watches every press (a prototype player).
      return (
        <column padding={20} onClick={() => pressed.push('frame')}>
          <box
            width={200}
            height={40}
            ref={(node: UiNode | null) => void (node !== null && (row = node))}
            onClick={() => pressed.push('row')}
          />
          {EditableText({ value: '', label: 'Email', onInput: event => typed.push(event.value) })}
        </column>
      );
    }
    const mounted = mountRuntime(<Canvas />);
    mounted.frame();

    expect(inspection.act(row, 'click')).toBe(true);
    const field = inspection.nodesAt(30, 75).find(node => node.type !== 'column')!;
    expect(inspection.act(field, 'setValue', 'ada@example.com')).toBe(true);

    expect(pressed).toEqual(['row', 'frame']);
    expect(typed.at(-1)).toBe('ada@example.com');
    // A row is no field: nothing is typed, and none other than the one named takes the text.
    expect(inspection.act(row, 'setValue', 'grace')).toBe(false);
    expect(typed.at(-1)).toBe('ada@example.com');
  });

  it('drags with a pointer pressed, moved and released, as a person drags', () => {
    let inspection!: InspectionService;
    const ended: DragOffset[] = [];
    function Canvas(_inputs: unknown, ctx: ComponentContext): UiChild {
      inspection = ctx.inject(InspectionService);
      return (
        <column padding={20}>
          <box
            width={40}
            height={40}
            backgroundColor="surface"
            modifiers={[draggable({ onEnd: offset => ended.push(offset) })]}
          />
        </column>
      );
    }
    const mounted = mountRuntime(
      <column>
        <Canvas />
      </column>
    );
    mounted.frame();

    expect(inspection.pointer('down', 40, 40)).toBe(true);
    for (let step = 1; step <= 5; step++) {
      inspection.pointer('move', 40 + step * 12, 40);
      mounted.frame();
    }
    inspection.pointer('up', 100, 40);
    mounted.frame();

    expect(ended).toHaveLength(1);
    expect(ended[0]!.x).toBeCloseTo(60);
    expect(ended[0]!.y).toBeCloseTo(0);
  });
});
