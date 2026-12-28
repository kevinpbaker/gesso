import type { UiNode } from 'gesso-core';

import type { ServedChannel } from '../channel/serveChannels';
import type { WorkerHandle } from '../worker/WorkerPorts';
import {
  agentAnswer,
  agentSurface,
  type AgentAnswer,
  type AgentCallContext,
  type AgentConfirmation,
  type AgentConfirmResult,
  type AgentSurfaceLike
} from './AgentSurface';
import { recordAgentActivity, type AgentActivitySink } from './activity';
import { AGENT_PORT, combineSurfaces, remoteSurface, serveAgentPort, type AgentConfirm } from './remote';
import { toolSurface, type AgentToolDefinition } from './tools';
import { uiSurface, type UiHost } from './ui';

/** What a thread that draws the application can offer an agent. */
export interface ApplicationAgentParts {
  /** The channels fed from this thread. */
  readonly channels: () => readonly ServedChannel[];
  /** The workers behind it, each asked over an agent port of its own. */
  readonly workers: () => Iterable<WorkerHandle>;
  /** The screen, once the application has started. */
  readonly ui: () => UiHost | undefined;
  /** Tools the application offers of its own accord (`useAgentTools`). */
  readonly tools?: () => readonly AgentToolDefinition[];
  /** How the application asks the person itself, on its own screen (`useAgentConfirm`). */
  readonly confirm?: () => AgentConfirmAsk | undefined;
  /**
   * The questions being put to the person now, counted for the whole
   * application: every agent connected to it is given the same one.
   */
  readonly questions?: { open: number };
  /** Where what agents do is written down for the person: the runtime's `AgentActivityService`. */
  readonly activity?: () => AgentActivitySink | undefined;
  /** What the application's code threw as it loaded, while that is still so; see `UiSurfaceOptions.problem`. */
  readonly problem?: () => string | undefined;
  /** A line to add to each tool's answer, when there is one to say (`useAgentNote`). */
  readonly note?: () => AgentNote | undefined;
}

/** The call an `AgentNote` is asked about: the tool, and who called it. */
export interface AgentNoteCall {
  readonly name: string;
  readonly context?: AgentCallContext;
  /** The answer's text, as the tool gave it, for a note not to repeat what it says. */
  readonly answer?: string;
}

/**
 * A line the application adds to every tool's answer, or undefined for
 * none: what an agent should hear whatever it asked, such as errors the
 * application hit since that agent's last call. See
 * `renderRoot(...).useAgentNote`.
 */
export type AgentNote = (call: AgentNoteCall) => string | undefined;

/** An error an application reported, as `errorNote` reads it: numbered in order, from 1. */
export interface NotedError {
  readonly index: number;
  readonly message: string;
  readonly stack?: string;
  /** Where it came from: a frame, a listener, the renderer, uncaught. */
  readonly source?: string;
}

/** The most errors a note names; the rest are counted. */
const NOTED_ERRORS = 3;

/**
 * A note that says which errors arrived since the calling session's last
 * call: how many, and the first line of the newest few, each with the
 * first place in its stack outside Gesso and RxJS. What a render worker
 * says by default (`useAgentNote`).
 */
export function errorNote(errors: () => readonly NotedError[]): AgentNote {
  const seen = new Map<string, number>();
  let anyCall: number | undefined;
  return ({ context, answer }) => {
    const session = context?.session ?? '';
    const list = errors();
    const last = list.at(-1)?.index ?? 0;
    // A session's first call starts from the last call of any session: a client that opens a session per call (a
    // script) still hears what broke since its last call, and an agent new to a running app hears what broke before it.
    const since = seen.get(session) ?? anyCall ?? 0;
    seen.set(session, last);
    anyCall = last;
    if (seen.size > 64) seen.delete(seen.keys().next().value!);
    // An error the answer itself already says (an app that threw as it started) is not said twice.
    const fresh = list.filter(
      error => error.index > since && !(answer ?? '').includes(error.message.split('\n')[0]!.slice(0, 80))
    );
    if (fresh.length === 0) return undefined;
    // The same error drawn at several frames is one line, counted.
    const lines = new Map<string, number>();
    for (const error of fresh) {
      const where = appFrame(error.stack);
      // A node's id runs to hundreds of characters and says nothing an agent can use; where it is written does.
      const message = error.message
        .split('\n')[0]!
        .replace(/ on node '[^']{40,}'/, '')
        .slice(0, 400)
        .replace(/\.$/, '');
      const line = `${message}${where === undefined ? '' : ` (at ${where})`}`;
      const times = lines.get(line) ?? 0;
      // Moved to the end: the newest kinds are the ones named.
      lines.delete(line);
      lines.set(line, times + 1);
    }
    const kinds = [...lines];
    const named = kinds.slice(-NOTED_ERRORS).map(([line, times]) => `${line}${times > 1 ? ` (×${times})` : ''}`);
    const rest = kinds.slice(0, -NOTED_ERRORS).reduce((sum, [, times]) => sum + times, 0);
    const more = rest > 0 ? ` and ${rest} more` : '';
    return `(${fresh.length} new error${fresh.length === 1 ? '' : 's'} in the app since your last call${more === '' ? '' : `, the newest ${named.length} kinds`}: ${named.join('; ')}${more}.)`;
  };
}

/** The first frame of a stack in the application's own code, not Gesso's, RxJS's or Vite's. */
function appFrame(stack: string | undefined): string | undefined {
  for (const line of stack?.split('\n') ?? []) {
    const at = /(?:\(|@|at )((?:https?:\/\/[^/\s]+)?\/[^\s()]+:\d+:\d+)/.exec(line)?.[1];
    if (at === undefined || /node_modules|\/gesso\/packages\/|\/@vite\/|\/@fs\/.*\/gesso\//.test(at)) continue;
    return at.replace(/^https?:\/\/[^/]+/, '').replace(/\?[^:]*(?=:\d+:\d+$)/, '');
  }
  return undefined;
}

/** A surface whose every answer ends with what `note` says, when it says anything. */
export function notedSurface(surface: AgentSurfaceLike, note: () => AgentNote | undefined): AgentSurfaceLike {
  return {
    ...surface,
    call: async (name, args, context) => {
      const result = await surface.call(name, args, context);
      let said: string | undefined;
      try {
        const answer = result.content.flatMap(item => (item.type === 'text' ? [item.text] : [])).join('\n');
        said = note()?.({ name, answer, ...(context === undefined ? {} : { context }) });
      } catch {
        // A note that throws adds nothing; the answer stands.
      }
      return said === undefined || said === ''
        ? result
        : { ...result, content: [...result.content, { type: 'text', text: said }] };
    }
  };
}

/** What an application's own question to the person is given beside the request; see `AgentConfirmAsk`. */
export interface AgentConfirmContext {
  /** A service of the running application, as a component injects it: `OverlayService`, to open a dialog. */
  inject<T extends object>(service: new () => T): T;
  /** The application's outermost content. A dialog given it as its environment draws in the app's theme. */
  readonly environment: UiNode | null;
  /** Aborted when the question is withdrawn because nobody answered in time: close the dialog then. */
  readonly signal: AbortSignal;
}

/**
 * Asks the person, on the application's own screen, whether an AI
 * agent's `@confirm` command may be sent: `renderRoot(App).useAgentConfirm(ask)`.
 * `gesso-components`' `agentConfirmDialog()` is one, drawn with its
 * `Dialog`. Answer `approved`, `declined`, or `{ unavailable: why }`.
 */
export type AgentConfirmAsk = (request: AgentConfirmation, context: AgentConfirmContext) => AgentConfirmResult;

/**
 * How long an in-app question waits for the person, in milliseconds,
 * before it is withdrawn and the agent told nobody answered: under the
 * two minutes the page gives a call, so the agent hears why.
 */
export const AGENT_CONFIRM_MS = 110_000;

/**
 * Answers an agent port with the whole application: the channels this
 * thread feeds, whatever each worker behind it serves, and the screen.
 *
 * The thread that draws is the one that knows all three, which is the
 * render worker in the worker configuration and the page in the single
 * thread one; both answer with this. The screen comes last, so a
 * channel tool keeps its name.
 */
export function serveApplicationAgent(port: MessagePort, parts: ApplicationAgentParts): () => void {
  const questions = parts.questions ?? { open: 0 };
  return serveAgentPort(port, (pageConfirm, asking) => {
    // The application's own question, on its screen, when it has one; else the page's, as before.
    const put: AgentConfirm = request => {
      const ask = parts.confirm?.();
      const context = parts.ui()?.agentContext?.();
      if (ask === undefined || context === undefined) {
        return pageConfirm(request);
      }
      if (context.hidden) {
        return { unavailable: "the app's window is hidden, so it cannot show the question" };
      }
      // Told down the port as well, so the far end can bring the screen to the person.
      const answered = asking(request);
      return askInApp(ask, request, context).finally(answered);
    };
    // Counted from before it is shown until it is answered, wherever it is shown: the page may ask in a dialog this
    // application draws. While one is open the screen tools do not act, so only the person answers it.
    const confirm: AgentConfirm = async request => {
      questions.open++;
      try {
        return await put(request);
      } finally {
        questions.open--;
      }
    };
    const workers = [...parts.workers()]
      .filter(worker => worker.spawned)
      .map(worker => remoteSurface(worker.open(AGENT_PORT), { confirm, onAsking: asking }));
    const whole = combineSurfaces([
      agentSurface(parts.channels(), { confirm }),
      ...workers,
      uiSurface(parts.ui, {
        confirm,
        asking: () => questions.open > 0,
        ...(parts.problem === undefined ? {} : { problem: parts.problem })
      }),
      ...(parts.tools === undefined ? [] : [toolSurface(parts.tools)])
    ]);
    const noted = parts.note === undefined ? whole : notedSurface(whole, parts.note);
    const activity = parts.activity;
    return activity === undefined ? noted : recordAgentActivity(noted, activity);
  });
}

/** An in-app question, withdrawn when nobody has answered in `AGENT_CONFIRM_MS`. */
async function askInApp(
  ask: AgentConfirmAsk,
  request: AgentConfirmation,
  context: { inject<T extends object>(service: new () => T): T; readonly environment: UiNode | null }
): Promise<AgentAnswer> {
  const withdrawn = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<AgentAnswer>(resolve => {
    timer = setTimeout(() => {
      withdrawn.abort();
      resolve({
        unavailable: `nobody answered the question on the app's screen in ${AGENT_CONFIRM_MS / 1000} seconds`
      });
    }, AGENT_CONFIRM_MS);
  });
  try {
    const asked = Promise.resolve(
      ask(request, { inject: context.inject, environment: context.environment, signal: withdrawn.signal })
    ).then(agentAnswer);
    return await Promise.race([asked, late]);
  } finally {
    clearTimeout(timer);
  }
}
