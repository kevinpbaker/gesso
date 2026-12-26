import type {
  UiBrowser,
  UiDevice,
  UiFormFactor,
  UiKeyModifiers,
  UiNode,
  UiOperatingSystem,
  UiSemanticsAction,
  UiSemanticsMap,
  UiSemanticsRecord,
  UiMotion,
  UiTheme
} from 'gesso-core';

import type { JsonSchema } from '../channel/ChannelSchema';
import {
  agentAnswer,
  refusal,
  SCOPE_META,
  type AgentAnswer,
  type AgentCallContext,
  type AgentConfirmation,
  type AgentConfirmResult,
  type AgentSurface,
  type AgentTool,
  type AgentToolResult
} from './AgentSurface';
import { designedTheme, designedThemeProblem, type AgentThemeName, type DesignThemes } from './designedTheme';
import type { RenderRequest } from './render';
import { grouped, RENDER_MAX_PIXELS, RENDER_MAX_PIXELS_LIMIT } from './renderLimits';
import { findTokens, formatThemeTokens, motionTokens, themeTokens, type TokenQuery } from './tokens';
import { withoutUnaskedData } from './tools';
import {
  changedOutline,
  describeRecord,
  outlineLines,
  outlineScreen,
  reachableRecords,
  rememberOutline,
  scopeOutline,
  wholeOutline,
  type OutlineMemory,
  type OutlineScreen
} from './uiOutline';
import { repairedArguments, validate } from './validate';

/**
 * The screen, as tools an agent can use.
 *
 * Channels are the application's own vocabulary, and the right way in
 * for anything they cover. Not everything is covered: a dialog's
 * buttons, a tab, a field the person is halfway through filling. For
 * those an agent has to do what a person does, and a canvas gives it
 * nothing to do that with: no DOM to query, no element to click.
 *
 * The semantics tree is the answer a screen reader already gets. Every
 * control has a role and an accessible name, a state, a value, and an
 * id, so an agent can read the screen as an outline and act on a
 * control by naming it. Acting goes through `applySemanticsAction`,
 * the path the accessibility mirror uses, which turns a press into the
 * same click a pointer makes and a value into the same edit a keyboard
 * makes: an agent can do exactly what a person could, no more, and an
 * open focus trap holds it as it holds Tab.
 *
 *   ui_snapshot   the screen as an outline, each control with a ref
 *   ui_press      press a control, by ref or by role and name
 *   ui_type       replace a field's text
 *   ui_focus      move focus to a control
 *   ui_key        press a key where focus is: Enter, Escape, Tab, ArrowDown
 *   tokens_view   the theme's colours, type, radii and spacing, by name
 *   render_frame  a module of the project drawn to a PNG, at a width
 *
 * The whole window can be long, so `ui_snapshot` reads one part when
 * asked (`ref`, `within`, `role`), and each action answers with what
 * changed since the outline the agent's session last read, with the
 * lines around it; `full: true` gives the whole outline instead. While
 * a modal layer is open, what is behind it is left out: it takes no
 * input, and a control named there is refused, as it is for a person.
 *
 * **These act as the person.** A press is the person's click, so an
 * agent can press anything the person could, a confirmation the screen
 * draws included. A control that must not be pressed by an agent
 * without the person's say, a dialog's Delete, carries `agentConfirm`,
 * and an agent's press, typing or key on it, or on anything inside it,
 * is put to the person first through `confirm`, as a `@confirm` command
 * is. The outline marks such a control `(asks the person first)`.
 *
 * A question put to the person that way is theirs alone. While one is
 * open (`asking`), the tools that act on the screen are refused,
 * whichever agent calls and whatever control they name, and the ones
 * that read it still answer.
 */

/** What the tools need of the running application. */
export interface UiHost {
  semanticsTree(): UiSemanticsMap;
  focusedNodeId(): string | null;
  applySemanticsAction(action: UiSemanticsAction): void;
  key(key: string, modifiers: UiKeyModifiers): void;
  /**
   * Runs a pending frame now. A tab in the background is sent no
   * frames, and without one an action's effect never reaches the tree
   * this reads back.
   */
  flush(): void;
  /**
   * The theme in force at a node, by semantics record id, or at the
   * application's outermost content when none is named. Optional, so a
   * host written before it still serves the other tools; without it,
   * `tokens_view` says it cannot answer.
   */
  theme?(at?: string): UiTheme | undefined;
  /** The motion vocabulary in force at a node, as `theme`; without it, `tokens_view` gives no motion. */
  motion?(at?: string): UiMotion | undefined;
  /** The themes the application designs in, if they are not its own; see `designedTheme`. */
  designThemes?(): DesignThemes;
  /**
   * The frame a module (and one of its exports) says it is drawn at, for
   * a `render_frame` given no width: a design editor's screen that names
   * its own frame. Undefined for one that says none; then width is needed.
   */
  frameOf?(
    module: string,
    exportName?: string
  ): RenderFrameDefault | undefined | Promise<RenderFrameDefault | undefined>;
  /**
   * The approval an agent needs to act on a control, by record id: the
   * nearest `agentConfirm` on it or above it. Optional; without it,
   * nothing on the screen asks.
   */
  agentConfirmAt?(id: string): string | true | undefined;
  /**
   * Where a modal record holds the screen, by record id: a test of
   * whether another record is in the same bounded part of the window
   * (the `OverlayScope` it is open in), or null for the whole window.
   * Optional; without it, every modal layer holds the whole window.
   */
  modalBound?(id: string): ((id: string) => boolean) | null;
  /**
   * Whether the node behind record `id` is inside the node `ancestor`,
   * through nodes with no record of their own. Optional; without it, a
   * modal leaves in reach only a record it controls and that record's own.
   */
  within?(id: string, ancestor: string): boolean;
  /** Draws a module of the project to a PNG; see `renderModule`. Optional, as `theme` is. */
  render?(request: RenderRequest): Promise<AgentToolResult>;
  /**
   * The window as last drawn, as a PNG: all of it, a region in logical
   * pixels, or the box of a record by id; text says why not when it
   * cannot be read back. Optional; without it, `ui_screenshot` says so.
   */
  capture?(
    area:
      | {
          readonly x: number;
          readonly y: number;
          readonly width: number;
          readonly height: number;
        }
      | { readonly id: string }
      | undefined,
    scale?: number
  ): Promise<
    | {
        png: Uint8Array;
        x: number;
        y: number;
        width: number;
        height: number;
        scale: number;
        note?: string;
      }
    | string
  >;
  /**
   * What an in-app question to the person needs (`useAgentConfirm`):
   * whether the window is hidden, the running application's services,
   * and its outermost content, for the question's theme.
   */
  agentContext?(): {
    readonly hidden: boolean;
    inject<T extends object>(service: new () => T): T;
    readonly environment: UiNode | null;
  };
}

export interface UiSurfaceOptions {
  /** How long the screen must hold still after an action before it is read back (default 50 ms). */
  quietMs?: number;
  /** The longest an action waits for that (default 1000 ms). */
  settleMs?: number;
  /**
   * Asks the person before an agent acts on a control marked
   * `agentConfirm`. Without it, such an action is refused.
   */
  confirm?: (request: AgentConfirmation) => AgentConfirmResult;
  /**
   * Whether the application is putting a question to the person now. The
   * tools that act on the screen are refused until it is answered.
   */
  asking?: () => boolean;
  /**
   * What went wrong when the application's code threw as it loaded: as
   * it started, so there is no screen, or as a change to it was taken
   * in, so the screen is the one from before the change. Said in place
   * of "has not started yet", and above the screen it left, so an agent
   * that just edited the code learns its edit broke the app.
   */
  problem?: () => string | undefined;
}

/** The most sessions whose last outline is remembered at once. */
const MAX_REMEMBERED = 64;

/** Keys that move around a screen rather than act on what has focus: never put to the person. */
const MOVING_KEYS = new Set([
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown'
]);

/** The controls whose value a moving key changes, so on them one asks as any other key does. */
const MOVED_BY_KEYS = new Set(['slider', 'spinbutton', 'radio', 'radiogroup', 'combobox', 'listbox', 'option', 'tab']);

/** Said for an action while a question to the person is open. */
const ASKING =
  'The app is asking the person to approve something, and only the person can answer, so nothing on the screen can be ' +
  'operated until they have. Reading it still works. Wait for their answer, then try again.';

const OPERATING_SYSTEMS: readonly UiOperatingSystem[] = ['ios', 'android', 'macos', 'windows', 'linux', 'other'];
const FORM_FACTORS: readonly UiFormFactor[] = ['phone', 'tablet', 'desktop'];
const BROWSERS: readonly UiBrowser[] = ['safari', 'chrome', 'edge', 'firefox', 'samsung', 'other'];

const THEME: JsonSchema = {
  type: 'string',
  description:
    'light, dark, app (the running application\'s own), or a theme by name with its side ("Ink dark"). Default: the ' +
    "design's light one, or in an application that designs nothing, its own."
};

const TARGET: Record<string, JsonSchema> = {
  ref: {
    type: 'string',
    description: 'Its ref in ui_snapshot: "e4".'
  },
  role: {
    type: 'string',
    description: 'Its role: "button", "textbox".'
  },
  name: {
    type: 'string',
    description: 'Its accessible name, in quotes in ui_snapshot.'
  },
  label: {
    type: 'string',
    description: 'The same as name.'
  }
};

const FULL: JsonSchema = {
  type: 'boolean',
  description: 'Answer with the whole outline, not only what changed.'
};

/** What an action answers with, said in each action's description. */
const CHANGED = 'Answers with what changed on the screen since the outline you last read, and what has focus.';

const TOOLS: readonly AgentTool[] = [
  {
    name: 'ui_snapshot',
    title: 'Read the screen',
    description:
      'The screen as an outline, as a screen reader would say it: each control with its role, name, state, value and ' +
      'a ref to act on it by. Read it before acting, and when an action did not do what you expected. Prefer a ' +
      'channel tool when one covers what you want. A whole window is long: read a part with ref, within or role. ' +
      'What an open modal covers is left out. Example: {"within": "Settings", "role": "switch"}.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: {
          type: 'string',
          description: 'Only this control and what is in it, by the ref an outline gave it ("e12").'
        },
        within: {
          type: 'string',
          description: 'Only what is under each control or group whose name has these words, ignoring case.'
        },
        role: {
          type: 'string',
          description: 'Only the controls of this role, such as "textbox", "button" or "switch".'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'ui_press',
    title: 'Press a control',
    description:
      'Presses a control, as a click would: by ref, or by name, with a role if more than one has it. ' +
      `${CHANGED} You act as the person here: a confirmation drawn on the screen is theirs to press, not yours, ` +
      'unless they asked you to. A control marked (asks the person first) is put to them first.',
    inputSchema: {
      type: 'object',
      properties: { ...TARGET, full: FULL },
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false
    },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'ui_type',
    title: 'Fill a field',
    description: `Replaces a text field's whole text: by ref, or by role and name. ${CHANGED} Press Enter with ui_key to submit.`,
    inputSchema: {
      type: 'object',
      properties: {
        ...TARGET,
        text: {
          type: 'string',
          description: 'The text the field should hold.'
        },
        full: FULL
      },
      required: ['text'],
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false
    },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'ui_focus',
    title: 'Focus a control',
    description: `Moves keyboard focus to a control, by ref or by role and name. ${CHANGED}`,
    inputSchema: {
      type: 'object',
      properties: { ...TARGET, full: FULL },
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'ui_key',
    title: 'Press a key',
    description:
      'Presses a key where focus is, as the keyboard would: Enter, Escape, Tab, ArrowDown, a letter. Modifiers are ' +
      `optional. ${CHANGED}`,
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'A KeyboardEvent key name, such as "Enter", "Escape" or "a".'
        },
        shift: { type: 'boolean' },
        ctrl: { type: 'boolean' },
        alt: { type: 'boolean' },
        meta: { type: 'boolean' },
        full: FULL
      },
      required: ['key'],
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false
    },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'tokens_view',
    title: 'Read the design tokens',
    description:
      "The theme's colours, type styles, corner radii, spacing scale and shadows, and the motion's durations, curves " +
      'and springs, by name and value. Read it before designing, and write the names, not raw values. Name a control ' +
      'to read the theme where it is. find looks values up the other way: which text style is Poppins 12/400, which ' +
      'colour is #e53935. Example: {"find": {"fontFamily": "Poppins", "fontSize": 12, "fontWeight": 400}}.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TARGET,
        theme: THEME,
        find: {
          type: 'object',
          description: "Values to find the theme's tokens for: the exact one when there is one, else the nearest.",
          properties: {
            fontFamily: { type: 'string' },
            fontSize: { type: 'number' },
            fontWeight: { type: ['string', 'number'] },
            lineHeight: {
              type: 'number',
              description: 'Pixels, or a multiple of the size when under 4.'
            },
            color: { type: 'string', description: 'A hex colour: #e53935.' },
            spacing: { type: 'number', description: 'Pixels.' },
            radius: { type: 'number', description: 'Pixels.' },
            duration: { type: 'number', description: 'Milliseconds: 250.' }
          },
          additionalProperties: false
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { [SCOPE_META]: 'design' }
  },
  {
    name: 'ui_screenshot',
    title: 'Look at the window',
    description:
      "A picture of the application's window as it is drawn now: all of it, one control and what is in it (by ref, " +
      'or by role and name), or a region in logical pixels. For what an outline cannot show: things that overlap, ' +
      'clip or sit out of line. It draws at 1x by default. Example: {"ref": "e12"}, or {"region": {"x": 0, "y": 0, ' +
      '"width": 320, "height": 400}}.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TARGET,
        region: {
          type: 'object',
          description: 'A part of the window, in logical pixels from its top left.',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            width: { type: 'number' },
            height: { type: 'number' }
          },
          required: ['x', 'y', 'width', 'height'],
          additionalProperties: false
        },
        scale: {
          type: 'number',
          description: "Device pixels per logical pixel, 0.25 up to the screen's own (default 1)."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { [SCOPE_META]: 'screen' }
  },
  {
    name: 'render_frame',
    title: 'Draw a frame',
    description:
      'Draws a module of the project to a PNG you can look at, as the application draws it: a mock, or a component ' +
      'with inputs. Look at what you build, at a phone width and a desktop one, before you call it done. Without a ' +
      'height it is as tall as its content (a component, a section); give one for a whole screen. For a phone, give ' +
      'device, which also draws for touch. The answer says the frame and scale it drew at. Example: {"module": ' +
      '"<module>", "width": 390, "height": 844, "device": {"os": "ios", "formFactor": "phone"}}, or {"module": ' +
      '"<module>", "export": "<Component>", "inputs": {"<input>": "<value>"}, "width": 200}.',
    inputSchema: {
      type: 'object',
      properties: {
        module: {
          type: 'string',
          description: "The module's path from the project root, as library_overview gives it."
        },
        export: {
          type: 'string',
          description: "The component or element to draw. Default: the module's default, else its only component."
        },
        inputs: {
          type: 'object',
          description: 'Inputs for a component, by name, as library_get lists them.'
        },
        width: {
          type: 'number',
          description: "In logical pixels: 390 for a phone. Default: a screen's own frame, where it says one."
        },
        height: {
          type: 'number',
          description: 'In logical pixels. Leave it out to fit the content.'
        },
        scale: {
          type: 'number',
          description: 'Device pixels per logical pixel, 1 to 3 (default 1), lowered to keep under maxPixels.'
        },
        maxPixels: {
          type: 'number',
          description: `The most device pixels in the picture: default ${grouped(RENDER_MAX_PIXELS)}, at most ${grouped(RENDER_MAX_PIXELS_LIMIT)}.`
        },
        theme: THEME,
        device: {
          type: 'object',
          description: 'The device the frame stands for. Default: the machine it is drawn on.',
          properties: {
            os: { type: 'string', enum: [...OPERATING_SYSTEMS] },
            formFactor: { type: 'string', enum: [...FORM_FACTORS] },
            browser: {
              type: 'string',
              enum: [...BROWSERS],
              description: 'The web browser, for what its own toolbar changes. Leave it out for none.'
            }
          },
          required: ['os', 'formFactor'],
          additionalProperties: false
        },
        pointer: {
          type: 'string',
          enum: ['fine', 'coarse'],
          description:
            'coarse (a finger) draws for touch. Default: coarse for a phone or tablet, else what the machine has.'
        }
      },
      required: ['module'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { [SCOPE_META]: 'design' }
  }
];

/**
 * The screen's tools, by name: what a relay that carries only the screen
 * (`gesso-electrobun`'s, to a desktop app's main process) lets through.
 * Listed from the tools themselves, so a tool added here is relayed
 * without the relay being told.
 */
export const SCREEN_TOOL_NAMES: readonly string[] = TOOLS.map(tool => tool.name);

/**
 * Short names for record ids.
 *
 * A record's id is its path through the tree, `root:0:0:component:1:0:1`,
 * which is exact and long, and an outline repeats one on every line an
 * agent reads. A ref is `e` and a number, given the first time a record
 * is seen and kept for as long as the surface lives, so the ref an agent
 * read in one snapshot still names the same control in the next.
 */
export class UiRefs {
  private readonly byId = new Map<string, string>();
  private readonly byRef = new Map<string, string>();

  refOf(id: string): string {
    let ref = this.byId.get(id);
    if (ref === undefined) {
      ref = `e${this.byId.size + 1}`;
      this.byId.set(id, ref);
      this.byRef.set(ref, id);
    }
    return ref;
  }

  /** The record id a ref names, or the input itself when it is not a ref this surface gave. */
  idOf(ref: string): string {
    return this.byRef.get(ref) ?? ref;
  }

  /** Whether this surface gave out the ref. */
  gave(ref: string): boolean {
    return this.byRef.has(ref);
  }
}

/**
 * The refs of each host, shared by every session's surface over it: a
 * ref one agent session read still names the same control in another,
 * as an agent that opens a session per call expects.
 */
const refsByHost = new WeakMap<object, UiRefs>();

function refsFor(host: object): UiRefs {
  let refs = refsByHost.get(host);
  if (refs === undefined) {
    refs = new UiRefs();
    refsByHost.set(host, refs);
  }
  return refs;
}

/** Whether a moving key changes the value of the control it is pressed on. */
function isMovedByKey(record: UiSemanticsRecord | undefined, key: string): boolean {
  return key !== 'Tab' && key !== 'Escape' && record?.role !== undefined && MOVED_BY_KEYS.has(record.role);
}

/** Said when the control a person approved an action on is no longer the one that was there. */
function changedMeanwhile(record: UiSemanticsRecord): string {
  return `${describeRecord(record)} changed or went away while the person was asked, so nothing was done. Read ui_snapshot, and ask again if it is still wanted.`;
}

/** Said before the screen when a press changed nothing on it in time: what it started may still be on its way. */
const NOTHING_YET =
  'The press was made, and nothing on the screen has changed yet. If it started something that takes a while, read the screen with ui_snapshot before you press again.';

/**
 * The tools, over a host. `host` returns undefined until the
 * application has started, and a tool called before then says so.
 */
export function uiSurface(host: () => UiHost | undefined, options: UiSurfaceOptions = {}): AgentSurface {
  const quietMs = options.quietMs ?? 50;
  const settleMs = options.settleMs ?? 1000;
  const refs = refsFor(host);
  /**
   * The outline each MCP session last read, by session id ('' for a
   * caller outside any session): what an action's answer is compared
   * with. Bounded, oldest forgotten first, as the server's sessions are.
   */
  const lastRead = new Map<string, OutlineMemory>();
  const remember = (context: AgentCallContext, screen: OutlineScreen): void => {
    const session = context.session ?? '';
    lastRead.delete(session);
    lastRead.set(session, rememberOutline(screen));
    if (lastRead.size > MAX_REMEMBERED) {
      lastRead.delete(lastRead.keys().next().value!);
    }
  };

  /** What a tool says with no screen to act on: why, when the application threw as it started. */
  const notStarted = (): AgentToolResult => {
    const problem = options.problem?.();
    return failure(
      problem === undefined
        ? 'The application has not started yet.'
        : `The application threw as it started, so there is no screen: ${problem}\nFix the code, save, and try again.`
    );
  };

  /** The screen as an outline, with the control `focused` names marked. */
  const outlineOf = (ui: UiHost, focused: string | null): OutlineScreen =>
    outlineScreen(
      ui.semanticsTree(),
      focused,
      id => refs.refOf(id),
      ui.agentConfirmAt === undefined ? undefined : id => ui.agentConfirmAt!(id),
      ui.modalBound === undefined ? undefined : id => ui.modalBound!(id),
      ui.within === undefined ? undefined : (id, ancestor) => ui.within!(id, ancestor)
    );

  /**
   * Waits until two readings of the screen agree, then returns the last:
   * the screen, and what to say above whatever part of it is answered.
   */
  const settled = async (ui: UiHost): Promise<{ readonly screen: OutlineScreen; readonly said: string }> => {
    const start = Date.now();
    let previous = '';
    for (;;) {
      ui.flush();
      const screen = outlineOf(ui, ui.focusedNodeId());
      const current = wholeOutline(screen);
      if (current === previous || Date.now() - start >= settleMs) {
        const problem = options.problem?.();
        return {
          screen,
          said:
            problem === undefined
              ? ''
              : `The last change to the code threw as it loaded, so this is the screen from before it: ${problem}\n\n`
        };
      }
      previous = current;
      await new Promise(resolve => setTimeout(resolve, quietMs));
    }
  };

  /**
   * Waits for a press to show: until the screen says something other than
   * `before`, or `settleMs` pass. Whether it did. A press that starts something (a write, a
   * request) leaves the screen as it was for a moment, which `settled` takes
   * for settled, so the answer said a dialog was open that then closed. Focus
   * is left out of both, because the press itself moves it.
   */
  const shown = async (ui: UiHost, before: string): Promise<boolean> => {
    const start = Date.now();
    for (;;) {
      ui.flush();
      if (wholeOutline(outlineOf(ui, null)) !== before) {
        return true;
      }
      if (Date.now() - start >= settleMs) {
        return false;
      }
      await new Promise(resolve => setTimeout(resolve, quietMs));
    }
  };

  /**
   * An action's answer: what changed since the session last read the
   * screen, or the whole screen when asked for it.
   */
  const answerAction = async (
    ui: UiHost,
    args: Readonly<Record<string, unknown>>,
    context: AgentCallContext,
    acted: string | undefined
  ): Promise<AgentToolResult> => {
    const { screen, said } = await settled(ui);
    const text =
      args.full === true ? wholeOutline(screen) : changedOutline(lastRead.get(context.session ?? ''), screen, acted);
    remember(context, screen);
    return success(said + text);
  };

  /**
   * The person's approval for an agent's action on a control marked
   * `agentConfirm`, or what the agent is told instead; null to go ahead.
   */
  const approval = async (
    ui: UiHost,
    record: UiSemanticsRecord,
    doing: {
      readonly command: string;
      readonly verb: string;
      readonly extra?: Record<string, unknown>;
    },
    context: AgentCallContext
  ): Promise<AgentToolResult | null> => {
    const asks = ui.agentConfirmAt?.(record.id);
    if (asks === undefined) {
      return null;
    }
    const what = `${doing.verb} ${describeRecord(record)}`;
    if (options.confirm === undefined) {
      return failure(
        `${describeRecord(record)} asks for the person's approval before an agent acts on it, and this application has ` +
          `given agents no way to ask. Ask the person to do it themselves.`
      );
    }
    let answer: AgentAnswer;
    try {
      answer = agentAnswer(
        await options.confirm({
          channel: 'screen',
          command: doing.command,
          arguments: { control: describeRecord(record), ...doing.extra },
          destructive: false,
          question: typeof asks === 'string' ? { title: asks } : { title: `Allow ${what}?` },
          ...(context.agent === undefined || context.agent === '' ? {} : { agent: context.agent })
        })
      );
    } catch (error) {
      answer = {
        unavailable: `asking failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
    return refusal(answer, what);
  };

  /** Whether the control an action named is the one still there, after the person was asked about it. */
  const same = (ui: UiHost, record: UiSemanticsRecord): boolean => {
    ui.flush();
    const now = ui.semanticsTree().get(record.id);
    return now !== undefined && now.disabled !== true && describeRecord(now) === describeRecord(record);
  };

  const act = async (
    args: Readonly<Record<string, unknown>>,
    doing: {
      readonly command: string;
      readonly verb: string;
      readonly extra?: Record<string, unknown>;
    },
    context: AgentCallContext,
    perform: (ui: UiHost, record: UiSemanticsRecord) => string | null
  ): Promise<AgentToolResult> => {
    const ui = host();
    if (ui === undefined) {
      return notStarted();
    }
    if (options.asking?.() === true) {
      return failure(ASKING);
    }
    ui.flush();
    const tree = ui.semanticsTree();
    // A control behind an open modal layer takes no input from a person, so none from an agent either.
    const reachable = reachableRecords(
      tree,
      ui.modalBound === undefined ? undefined : id => ui.modalBound!(id),
      ui.within === undefined ? undefined : (id, ancestor) => ui.within!(id, ancestor)
    );
    const hidden = typeof args.ref === 'string' ? tree.get(refs.idOf(args.ref)) : undefined;
    const cover = hidden === undefined ? undefined : reachable.behind.get(hidden.id);
    if (hidden !== undefined && cover !== undefined) {
      return failure(
        `${describeRecord(hidden)} is behind the ${describeRecord(cover)}, which is modal: it takes no ` +
          'input until that closes.'
      );
    }
    const found = resolveTarget(reachable.tree, args, refs, doing.command);
    if (typeof found === 'string') {
      return failure(found);
    }
    if (found.disabled === true) {
      return failure(`${describeRecord(found)} is disabled.`);
    }
    if (doing.command !== 'focus' && ui.agentConfirmAt?.(found.id) !== undefined) {
      const refused = await approval(ui, found, doing, context);
      if (refused !== null) {
        return refused;
      }
      // They took a while to answer: what they approved is done only to the control they were asked about.
      if (options.asking?.() === true) {
        return failure(ASKING);
      }
      if (!same(ui, found)) {
        return failure(changedMeanwhile(found));
      }
    }
    const before = doing.command === 'press' ? wholeOutline(outlineOf(ui, null)) : undefined;
    const problem = perform(ui, found);
    if (problem !== null) {
      return failure(problem);
    }
    if (before === undefined || (await shown(ui, before))) {
      return answerAction(ui, args, context, found.id);
    }
    const answer = await answerAction(ui, args, context, found.id);
    const [first, ...rest] = answer.content;
    return first?.type === 'text' && answer.isError !== true
      ? {
          ...answer,
          content: [{ type: 'text', text: `${NOTHING_YET}\n\n${first.text}` }, ...rest]
        }
      : answer;
  };

  const answer = async (
    name: string,
    args: Readonly<Record<string, unknown>>,
    context: AgentCallContext
  ): Promise<AgentToolResult> => {
    // A theme by any other name would draw the application's own and say it drew that name.
    if (name === 'render_frame' || name === 'tokens_view') {
      const problem = designedThemeProblem(args.theme, host()?.designThemes?.() ?? {});
      if (problem !== null) {
        return failure(`${name} ${problem}`);
      }
    }
    switch (name) {
      case 'ui_snapshot': {
        const ui = host();
        if (ui === undefined) {
          return notStarted();
        }
        const { screen, said } = await settled(ui);
        const ref = typeof args.ref === 'string' && args.ref !== '' ? args.ref : undefined;
        const scope = {
          ...(ref === undefined ? {} : { ref, id: refs.idOf(ref) }),
          ...(typeof args.within === 'string' ? { within: args.within } : {}),
          ...(typeof args.role === 'string' ? { role: args.role } : {})
        };
        remember(context, screen);
        return success(said + (Object.keys(scope).length === 0 ? wholeOutline(screen) : scopeOutline(screen, scope)));
      }
      case 'ui_press':
        return act(
          args,
          { command: 'press', verb: 'pressing' },
          context,
          (ui, record) => (ui.applySemanticsAction({ id: record.id, action: 'click' }), null)
        );
      case 'ui_focus':
        return act(
          args,
          { command: 'focus', verb: 'focusing' },
          context,
          (ui, record) => (ui.applySemanticsAction({ id: record.id, action: 'focus' }), null)
        );
      case 'ui_type':
        if (typeof args.text !== 'string') {
          return failure('ui_type needs text: the text the field should hold.');
        }
        return act(
          args,
          { command: 'type', verb: 'typing into', extra: { text: args.text } },
          context,
          (ui, record) => {
            if (record.states?.includes('readonly')) {
              return `${describeRecord(record)} is read-only.`;
            }
            ui.applySemanticsAction({
              id: record.id,
              action: 'setValue',
              value: args.text as string
            });
            return null;
          }
        );
      case 'ui_key': {
        const ui = host();
        if (ui === undefined) {
          return notStarted();
        }
        if (typeof args.key !== 'string' || args.key === '') {
          return failure('ui_key needs key: a KeyboardEvent key name, such as "Enter".');
        }
        if (options.asking?.() === true) {
          return failure(ASKING);
        }
        // A key that acts (Enter, Space, a letter) acts on what has focus, so it asks as a press of that would.
        const focusedId = ui.focusedNodeId();
        const focusedRecord = focusedId === null ? undefined : ui.semanticsTree().get(focusedId);
        const acts = !MOVING_KEYS.has(args.key) || isMovedByKey(focusedRecord, args.key);
        if (focusedId !== null && acts && ui.agentConfirmAt?.(focusedId) !== undefined) {
          // Focus can be on a node the screen announces nothing for, inside one that asks.
          const record = focusedRecord ?? ({ id: focusedId } as UiSemanticsRecord);
          const refused = await approval(
            ui,
            record,
            {
              command: 'key',
              verb: `pressing ${args.key} on`,
              extra: { key: args.key }
            },
            context
          );
          if (refused !== null) {
            return refused;
          }
          if (options.asking?.() === true) {
            return failure(ASKING);
          }
          // The question took focus, and gives it back; the key goes to the control the person was asked about.
          ui.flush();
          if (ui.focusedNodeId() !== focusedId) {
            ui.applySemanticsAction({ id: focusedId, action: 'focus' });
          }
          if (ui.focusedNodeId() !== focusedId || (focusedRecord !== undefined && !same(ui, focusedRecord))) {
            return failure(changedMeanwhile(record));
          }
        }
        ui.key(args.key, {
          shift: args.shift === true,
          ctrl: args.ctrl === true,
          alt: args.alt === true,
          meta: args.meta === true
        });
        return answerAction(ui, args, context, focusedRecord?.id);
      }
      case 'tokens_view': {
        const ui = host();
        if (ui === undefined) {
          return notStarted();
        }
        if (ui.theme === undefined) {
          return failure('This application does not report its theme to agents.');
        }
        let at: UiSemanticsRecord | undefined;
        if (args.ref !== undefined || args.role !== undefined || args.name !== undefined || args.label !== undefined) {
          ui.flush();
          const found = resolveTarget(ui.semanticsTree(), args, refs);
          if (typeof found === 'string') {
            return failure(found);
          }
          at = found;
        }
        // A control named is read where it is. Otherwise the theme
        // asked for, or the one being designed in, which for a design
        // editor is its project's and not the editor's own.
        let theme: UiTheme | undefined;
        let which: string;
        if (at !== undefined) {
          theme = ui.theme(at.id);
          which = `The theme in force at ${describeRecord(at)}`;
        } else {
          const designed = designedTheme(args.theme as AgentThemeName | undefined, ui.designThemes?.() ?? {}, () =>
            ui.theme?.()
          );
          theme = designed.scheme === 'app' ? ui.theme() : designed.theme;
          which =
            designed.scheme === 'app'
              ? "The theme in force at the application's outermost content"
              : `The ${designed.name} theme being designed in`;
        }
        if (theme === undefined) {
          return failure('The application has not drawn anything yet, so no theme is in force.');
        }
        const motion =
          at !== undefined
            ? ui.motion?.(at.id)
            : args.theme === 'app'
              ? ui.motion?.()
              : (ui.designThemes?.().motion ?? ui.motion?.());
        const tokens = {
          ...themeTokens(theme),
          ...(motion === undefined ? {} : { motion: motionTokens(motion) })
        };
        if (typeof args.find === 'object' && args.find !== null) {
          const found = findTokens(tokens, args.find as TokenQuery);
          return {
            content: [{ type: 'text', text: [`${which}:`, ...found].join('\n') }],
            structuredContent: { found },
            isError: false
          };
        }
        return {
          content: [{ type: 'text', text: formatThemeTokens(tokens, which) }],
          structuredContent: tokens as unknown as Record<string, unknown>,
          isError: false
        };
      }
      case 'ui_screenshot': {
        const ui = host();
        if (ui === undefined) {
          return notStarted();
        }
        if (ui.capture === undefined) {
          return failure('This application does not let agents look at its window.');
        }
        await settled(ui);
        let area: Parameters<NonNullable<UiHost['capture']>>[0];
        let what = 'The window';
        if (args.ref !== undefined || args.role !== undefined || args.name !== undefined || args.label !== undefined) {
          const found = resolveTarget(ui.semanticsTree(), args, refs);
          if (typeof found === 'string') {
            return failure(found);
          }
          area = { id: found.id };
          what = describeRecord(found);
        } else if (typeof args.region === 'object' && args.region !== null) {
          const region = args.region as Record<string, unknown>;
          if (!['x', 'y', 'width', 'height'].every(key => typeof region[key] === 'number')) {
            return failure('region needs x, y, width and height, in logical pixels.');
          }
          area = region as {
            x: number;
            y: number;
            width: number;
            height: number;
          };
          what = 'The region';
        }
        const shot = await ui.capture(area, typeof args.scale === 'number' ? args.scale : 1);
        if (typeof shot === 'string') {
          return failure(shot);
        }
        return {
          content: [
            {
              type: 'text',
              text: `${what}, ${shot.width}×${shot.height} at ${shot.x},${shot.y} in the window, drawn at ${shot.scale}x.${shot.note === undefined ? '' : ` ${shot.note}`}`
            },
            { type: 'image', data: base64(shot.png), mimeType: 'image/png' }
          ],
          structuredContent: {
            x: shot.x,
            y: shot.y,
            width: shot.width,
            height: shot.height,
            scale: shot.scale
          },
          isError: false
        };
      }
      case 'render_frame': {
        const ui = host();
        if (ui === undefined) {
          return notStarted();
        }
        if (ui.render === undefined) {
          return failure('This application cannot draw frames for agents.');
        }
        if (typeof args.module !== 'string' || args.module === '') {
          return failure(
            "render_frame needs module: the module's path from the project root, as library_overview gives it."
          );
        }
        // No width: the frame the module says it is drawn at, where the application knows one.
        let own: RenderFrameDefault | undefined;
        if (args.width === undefined && ui.frameOf !== undefined) {
          own = await ui.frameOf(args.module, typeof args.export === 'string' ? args.export : undefined);
          if (own !== undefined) {
            args = {
              ...args,
              width: own.width,
              ...(args.height === undefined ? { height: own.height } : {}),
              ...(args.device === undefined && own.device !== undefined ? { device: own.device } : {})
            };
          }
        }
        if (args.width === undefined) {
          // A module that cannot be drawn at any width is said first: a mistyped path was answered with "needs width",
          // and the path was found wrong only on the call after.
          const tried = await ui.render({
            ...args,
            width: 390
          } as unknown as RenderRequest);
          if (tried.isError === true) {
            return tried;
          }
        }
        if (typeof args.width !== 'number' || !(args.width > 0)) {
          return failure('render_frame needs width: a number of logical pixels above zero, such as 390.');
        }
        if (args.pointer !== undefined && args.pointer !== 'fine' && args.pointer !== 'coarse') {
          return failure('render_frame takes pointer "fine" (a mouse) or "coarse" (a finger).');
        }
        if (args.device !== undefined) {
          const device = args.device as {
            os?: unknown;
            formFactor?: unknown;
            browser?: unknown;
          } | null;
          if (
            typeof device !== 'object' ||
            device === null ||
            !OPERATING_SYSTEMS.includes(device.os as UiOperatingSystem) ||
            !FORM_FACTORS.includes(device.formFactor as UiFormFactor) ||
            (device.browser !== undefined && !BROWSERS.includes(device.browser as UiBrowser))
          ) {
            return failure(
              `render_frame's device is {"os", "formFactor", "browser"?}: os one of ${OPERATING_SYSTEMS.join(', ')}, ` +
                `formFactor one of ${FORM_FACTORS.join(', ')}, and browser, if given, one of ${BROWSERS.join(', ')}. ` +
                'Example: {"os": "ios", "formFactor": "phone", "browser": "chrome"}.'
            );
          }
        }
        const drawn = await ui.render(args as unknown as RenderRequest);
        if (own === undefined || drawn.isError === true) {
          return drawn;
        }
        // Said first, so the agent knows which size it is looking at.
        const said = `At its own frame, ${own.name} (${own.width} × ${own.height}).`;
        return {
          ...drawn,
          content: [{ type: 'text', text: said }, ...drawn.content]
        };
      }
      default:
        return failure(`There is no tool called ${name}.`);
    }
  };

  return {
    tools: () => TOOLS,
    call: async (name, args = {}, context = {}) => {
      const tool = TOOLS.find(each => each.name === name);
      if (tool === undefined) {
        return failure(`There is no tool called ${name}.`);
      }
      // As an application's own tools are: a find given as text ("#2C4058") was passed over in silence, and the whole
      // theme came back as if it had been asked for.
      const input = repairedArguments(tool.inputSchema, args) as Readonly<Record<string, unknown>>;
      const problem = validate(tool.inputSchema, input);
      if (problem !== null) {
        const how = name === 'tokens_view' && typeof input.find === 'string' ? ` ${FIND_EXAMPLE}` : '';
        return failure(`${name}: ${problem}${how}`);
      }
      return withoutUnaskedData(await answer(name, input, context), context);
    },
    resources: () => [],
    read: () => undefined,
    dispose: () => {}
  };
}

/** Said when tokens_view's `find` is text: which value it is, the text alone does not say. */
const FIND_EXAMPLE =
  'Say what the value is: {"find": {"color": "#e53935"}}, {"find": {"fontSize": 14}}, {"find": {"radius": 8}}.';

/** What `UiHost.frameOf` answers: the frame's name, its size and the device it stands for. */
export interface RenderFrameDefault {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly device?: UiDevice;
}

/**
 * The tree as an indented outline, one control per line:
 *
 *   - button "Add one" [e3]
 *   - textbox "Title" value="Groceries" [e4] (focused)
 *
 * Text, because an agent reads it, and an outline is a third the size
 * of the same tree as JSON. A record with neither a role nor a name is
 * structure, and its children are lifted to its depth.
 */
export function outline(
  tree: UiSemanticsMap,
  focused: string | null,
  refs: UiRefs = new UiRefs(),
  asks?: (id: string) => unknown
): string {
  const lines = outlineLines(tree, focused, id => refs.refOf(id), asks);
  return lines.length === 0 ? '(the screen announces nothing)' : lines.map(line => line.text).join('\n');
}

/** The roles an action can be taken on, by action: what a name alone prefers when it matches more than one record. */
const PRESSABLE = new Set([
  'button',
  'link',
  'checkbox',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'radio',
  'option',
  'treeitem',
  'combobox'
]);
const TYPEABLE = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
const FITS: Readonly<Record<string, ReadonlySet<string>>> = {
  press: PRESSABLE,
  type: TYPEABLE,
  focus: new Set([...PRESSABLE, ...TYPEABLE, 'slider'])
};

/**
 * The record an action names: by ref, or by role and name (`label` is
 * the same as `name`, as `flow_play` takes it). A name matches exactly
 * before it matches as a part, ignoring case, so "Save" finds the
 * button called Save rather than "Save as".
 *
 * A name alone often matches more than one record: a card titled "Sign
 * In" over its Sign In button. Given the action (`press`, `type`,
 * `focus`), the one record of those that the action can be taken on is
 * chosen. Otherwise more than one match is an error listing them with
 * their roles and refs, because guessing which of two buttons an agent
 * meant is how the wrong one gets pressed.
 */
export function resolveTarget(
  tree: UiSemanticsMap,
  args: Readonly<Record<string, unknown>>,
  refs: UiRefs = new UiRefs(),
  action?: string
): UiSemanticsRecord | string {
  const ref = typeof args.ref === 'string' ? args.ref : undefined;
  const role = typeof args.role === 'string' ? args.role : undefined;
  const name = typeof args.name === 'string' ? args.name : typeof args.label === 'string' ? args.label : undefined;
  if (ref !== undefined) {
    if (/^e\d+$/.test(ref) && !refs.gave(ref)) {
      return (
        `${ref} is not a ref this app gave out: refs come from ui_snapshot and the answers of ui_* actions, and start ` +
        'again when the app reloads. Read ui_snapshot for current refs, or name the control by role and name.'
      );
    }
    return (
      tree.get(refs.idOf(ref)) ??
      `Nothing on the screen has the ref ${ref} now: the control it named is gone. Read ui_snapshot again for current refs.`
    );
  }
  if (role === undefined && name === undefined) {
    return 'Say which control: a ref from ui_snapshot, or its name (or label), with a role when more than one has it.';
  }
  const candidates = [...tree.values()].filter(record => role === undefined || record.role === role);
  let matches = candidates;
  const fits = role === undefined && action !== undefined ? FITS[action] : undefined;
  if (name !== undefined) {
    const wanted = name.toLowerCase();
    const exact = candidates.filter(record => record.label?.toLowerCase() === wanted);
    const partial = candidates.filter(record => record.label?.toLowerCase().includes(wanted));
    matches = exact.length > 0 ? exact : partial;
    if (fits !== undefined && matches.length > 1) {
      // The controls the action can be taken on, among the exact matches, else among the partial ones.
      const fitting = [exact, partial]
        .map(tier => tier.filter(record => record.role !== undefined && fits.has(record.role)))
        .find(tier => tier.length > 0);
      if (fitting !== undefined) {
        matches = fitting;
      }
    }
  }
  const wanted = [role, name === undefined ? undefined : JSON.stringify(name)].filter(Boolean).join(' ');
  if (matches.length === 1) {
    return matches[0];
  }
  if (matches.length === 0) {
    const nearby = candidates
      .filter(record => record.role !== undefined)
      .slice(0, 10)
      .map(record => `${describeRecord(record)} [${refs.refOf(record.id)}]`);
    return `Nothing on the screen is ${wanted}.${nearby.length > 0 ? ` Some that are: ${nearby.join('; ')}.` : ''}`;
  }
  const roles = new Set(matches.map(record => record.role));
  return `${matches.length} controls are ${wanted}: ${matches
    .slice(0, 10)
    .map(record => `${describeRecord(record)} [${refs.refOf(record.id)}]`)
    .join('; ')}. Use a ref${roles.size > 1 && role === undefined ? ', or add a role' : ''}.`;
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

function success(text: string): AgentToolResult {
  return { content: [{ type: 'text', text }], isError: false };
}

function failure(text: string): AgentToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}
