import {
  agentAnswer,
  WAITS_UP_TO,
  type AgentAnswer,
  type AgentCallContext,
  type AgentConfirmation,
  type AgentConfirmResult,
  type AgentResource,
  type AgentSurfaceChange,
  type AgentSurfaceLike,
  type AgentTool,
  type AgentToolResult
} from './AgentSurface';

/**
 * An agent surface across a thread.
 *
 * A web application's channels are served in workers, and an agent
 * reaches the page, so the surface has to cross from one to the other.
 * The worker that serves channels answers a `gesso:agent` port with its
 * own surface (`serveAgentPort`); the page holds the other end as a
 * surface of its own (`remoteSurface`); and a thread that knows several
 * such ports, the render worker with its channel workers behind it,
 * offers them as one (`combineSurfaces`).
 *
 * The four operations cross as they are. MCP itself is spoken only at
 * the end that faces the agent, so nothing in a worker parses JSON-RPC.
 */

export { AGENT_PORT } from './port';

/** What crosses an agent port, page to worker. */
export type AgentPortRequest =
  | { id: number; op: 'tools' }
  | { id: number; op: 'resources' }
  | { id: number; op: 'call'; name: string; args?: Readonly<Record<string, unknown>>; context?: AgentCallContext }
  | { id: number; op: 'read'; uri: string };

/** A request before it is given an id. */
type Unsent<T> = T extends unknown ? Omit<T, 'id'> : never;

/** What crosses back. */
export type AgentPortResponse = { id: number; result: unknown } | { id: number; error: string };

/**
 * The question going the other way: a command marked `@confirm` needs
 * a person, the person is at the far end, so the thread that serves
 * the channel asks down the port it was asked on and waits.
 */
export type AgentPortConfirm =
  | { confirm: number; request: AgentConfirmation }
  | { confirm: number; answer: AgentAnswer };

/**
 * News going the other way: the thread is putting a question to the
 * person on its own screen (`useAgentConfirm`), and then that it has
 * an answer. The far end may be the only one able to bring the screen
 * to the person: a desktop window on another Space, or behind another
 * application, shows its question to nobody.
 */
export type AgentPortAsking = { asking: number; question: AgentConfirmation } | { asked: number };

/**
 * News going the other way: the thread took the port and is loading the
 * code that answers it, and then that it has. What was asked meanwhile
 * waits in the port, in order. Without this, a listing asked over a slow
 * network would be given up on as a thread with nothing to offer, and
 * WebMCP, which lists once, would offer no tools for as long as the page
 * is open.
 */
export interface AgentPortStarting {
  starting: boolean;
}

/** How a thread asks the person, wherever the person is. */
export type AgentConfirm = (request: AgentConfirmation) => AgentConfirmResult;

/**
 * Says a question is on this thread's own screen now; returns what to
 * call once it is answered or withdrawn.
 */
export type AgentAsking = (request: AgentConfirmation) => () => void;

/**
 * Told when the thread at the other end of a port puts a question to the
 * person on its own screen; may return what to call once it is answered
 * or withdrawn. See `remoteSurface`'s `onAsking`.
 */
export type AgentOnAsking = (request: AgentConfirmation) => (() => void) | void;

/** A `MessagePort`, or anything that posts and receives like one. */
type AgentPort = Pick<MessagePort, 'postMessage' | 'onmessage'>;

/**
 * Answers a port with a surface.
 *
 * The surface is made on the first request rather than when the port
 * arrives: a port is opened by a page that may never ask anything, and
 * a surface subscribes to every view key once it is used. It is given
 * a `confirm` that asks the far end of this port, so a command marked
 * `@confirm` reaches the person wherever they are; the far end answers
 * no when it has no way to ask.
 */
export function serveAgentPort(
  port: AgentPort,
  makeSurface: (confirm: AgentConfirm, asking: AgentAsking) => AgentSurfaceLike
): () => void {
  let surface: AgentSurfaceLike | undefined;
  let nextConfirm = 1;
  const asking = new Map<number, (answer: AgentAnswer) => void>();
  const confirm: AgentConfirm = request =>
    new Promise(resolve => {
      const id = nextConfirm++;
      asking.set(id, resolve);
      port.postMessage({ confirm: id, request } satisfies AgentPortConfirm);
    });
  // A question on this thread's own screen, told to the far end so it can bring the screen to the person.
  let nextAsking = 1;
  const onScreen: AgentAsking = question => {
    const id = nextAsking++;
    port.postMessage({ asking: id, question } satisfies AgentPortAsking);
    let told = false;
    return () => {
      if (told) return;
      told = true;
      port.postMessage({ asked: id } satisfies AgentPortAsking);
    };
  };
  port.onmessage = async event => {
    const data = event.data as AgentPortRequest | AgentPortConfirm;
    if ('confirm' in data && 'answer' in data) {
      asking.get(data.confirm)?.(data.answer);
      asking.delete(data.confirm);
      return;
    }
    const request = data as AgentPortRequest;
    if (typeof request?.id !== 'number') {
      return;
    }
    surface ??= makeSurface(confirm, onScreen);
    try {
      port.postMessage({ id: request.id, result: await answer(surface, request) } satisfies AgentPortResponse);
    } catch (error) {
      port.postMessage({
        id: request.id,
        error: error instanceof Error ? error.message : String(error)
      } satisfies AgentPortResponse);
    }
  };
  return () => {
    port.onmessage = null;
    surface?.dispose?.();
    for (const resolve of asking.values()) {
      resolve({ unavailable: 'the window that was asking closed' });
    }
    asking.clear();
  };
}

function answer(surface: AgentSurfaceLike, request: AgentPortRequest): unknown {
  switch (request.op) {
    case 'tools':
      return surface.tools();
    case 'resources':
      return surface.resources();
    case 'call':
      return surface.call(request.name, request.args, request.context);
    case 'read':
      return surface.read(request.uri) ?? null;
  }
}

/**
 * The surface at the other end of a port.
 *
 * A request nobody answers within `timeoutMs` (default 2000) is taken
 * as a thread with nothing to offer: a worker that serves no channels
 * never installs the answering side, and an agent asking the whole
 * application should hear about the threads that do rather than wait
 * on one that does not. A thread that says it is still loading
 * (`AgentPortStarting`) has something to offer, so until it has loaded
 * every request is given as long as a call, `callTimeoutMs`.
 *
 * `onAsking` is told when the thread at the other end puts a question
 * to the person on its own screen, and the function it returns is
 * called once that question is answered or withdrawn. A desktop main
 * process uses it to bring the window to the person: a window on another
 * Space, or behind another application, shows its question to nobody,
 * and the agent waits until the question is withdrawn.
 */
export function remoteSurface(
  port: AgentPort,
  options: { timeoutMs?: number; callTimeoutMs?: number; confirm?: AgentConfirm; onAsking?: AgentOnAsking } = {}
): AgentSurfaceLike {
  const timeoutMs = options.timeoutMs ?? 2000;
  /** The questions the far end has on its screen now, with what to call when each is answered. */
  const onScreen = new Map<number, (() => void) | void>();
  const callTimeoutMs = options.callTimeoutMs ?? 120_000;
  /** How long each tool listed says it may wait, for the calls of it. */
  const waits = new Map<string, number>();
  let next = 1;
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; wait: () => void }
  >();
  /** Whether the far end is loading the code that answers; see `AgentPortStarting`. */
  let starting = false;
  port.onmessage = event => {
    const state = event.data as AgentPortStarting;
    if (state !== null && typeof state === 'object' && 'starting' in state) {
      starting = state.starting;
      for (const waiting of pending.values()) {
        waiting.wait();
      }
      return;
    }
    const news = event.data as AgentPortAsking;
    if (news !== null && typeof news === 'object' && 'asking' in news) {
      onScreen.set(news.asking, options.onAsking?.(news.question));
      return;
    }
    if (news !== null && typeof news === 'object' && 'asked' in news) {
      const done = onScreen.get(news.asked);
      onScreen.delete(news.asked);
      done?.();
      return;
    }
    const question = event.data as AgentPortConfirm;
    if (question !== null && typeof question === 'object' && 'request' in question) {
      // Asked to put a command to the person. With nobody to ask, the
      // command is not sent, and the agent is told nobody could be asked.
      const unavailable: AgentAnswer = { unavailable: 'this application has no way to ask the person here' };
      void Promise.resolve(options.confirm?.(question.request) ?? unavailable).then(
        answer =>
          port.postMessage({ confirm: question.confirm, answer: agentAnswer(answer) } satisfies AgentPortConfirm),
        (error: unknown) =>
          port.postMessage({
            confirm: question.confirm,
            answer: { unavailable: `asking failed: ${error instanceof Error ? error.message : String(error)}` }
          } satisfies AgentPortConfirm)
      );
      return;
    }
    const response = event.data as AgentPortResponse;
    const waiting = pending.get(response?.id);
    if (waiting === undefined) {
      return;
    }
    pending.delete(response.id);
    if ('error' in response) {
      waiting.reject(new Error(response.error));
    } else {
      waiting.resolve(response.result);
    }
  };
  const ask = <T>(request: Unsent<AgentPortRequest>, fallback: T, timeout = timeoutMs): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = next++;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(
          () => {
            pending.delete(id);
            resolve(fallback);
          },
          starting ? Math.max(timeout, callTimeoutMs) : timeout
        );
      };
      wait();
      pending.set(id, {
        wait,
        resolve: value => {
          clearTimeout(timer);
          resolve(value as T);
        },
        reject: error => {
          clearTimeout(timer);
          reject(error);
        }
      });
      port.postMessage({ ...request, id });
    });
  return {
    tools: () =>
      ask<readonly AgentTool[]>({ op: 'tools' }, []).then(tools => {
        for (const tool of tools) {
          const wait = tool._meta?.[WAITS_UP_TO];
          if (typeof wait === 'number') {
            waits.set(tool.name, wait);
          }
        }
        return tools;
      }),
    resources: () => ask<readonly AgentResource[]>({ op: 'resources' }, []),
    // A command may wait on the person through `confirm`, so a call is
    // given far longer than a listing before it is abandoned; a tool
    // that waits on purpose, as long as it said, and a moment more.
    call: (name, args, context) =>
      ask<AgentToolResult>(
        { op: 'call', name, args, ...(context === undefined ? {} : { context }) },
        { content: [{ type: 'text', text: `${name} did not answer in time.` }], isError: true },
        Math.max(timeoutMs, callTimeoutMs, waits.has(name) ? waits.get(name)! + 5_000 : 0)
      ),
    read: async uri => (await ask<Record<string, unknown> | null>({ op: 'read', uri }, null)) ?? undefined
  };
}

/**
 * Several surfaces as one: tools and resources listed together, a call
 * or a read sent to whichever surface listed it. When two list the same
 * name, the first keeps it, as the order of the threads is the order
 * the application registered them in.
 */
export function combineSurfaces(surfaces: readonly AgentSurfaceLike[]): AgentSurfaceLike {
  const toolOwners = new Map<string, AgentSurfaceLike>();
  const resourceOwners = new Map<string, AgentSurfaceLike>();

  const tools = async () => {
    const lists = await Promise.all(surfaces.map(surface => surface.tools()));
    toolOwners.clear();
    const out: AgentTool[] = [];
    lists.forEach((list, index) => {
      for (const tool of list) {
        if (!toolOwners.has(tool.name)) {
          toolOwners.set(tool.name, surfaces[index]);
          out.push(tool);
        }
      }
    });
    return out;
  };

  const resources = async () => {
    const lists = await Promise.all(surfaces.map(surface => surface.resources()));
    resourceOwners.clear();
    const out: AgentResource[] = [];
    lists.forEach((list, index) => {
      for (const resource of list) {
        if (!resourceOwners.has(resource.uri)) {
          resourceOwners.set(resource.uri, surfaces[index]);
          out.push(resource);
        }
      }
    });
    return out;
  };

  const watchable = surfaces.filter(surface => surface.watch !== undefined);
  return {
    tools,
    resources,
    ...(watchable.length === 0
      ? {}
      : {
          watch: (listener: (change: AgentSurfaceChange) => void) => {
            const stops = watchable.map(surface => surface.watch!(listener));
            return () => stops.forEach(stop => stop());
          }
        }),
    call: async (name, args, context) => {
      if (!toolOwners.has(name)) {
        await tools();
      }
      const owner = toolOwners.get(name);
      if (owner === undefined) {
        const known = [...toolOwners.keys()].join(', ');
        // Nothing offered at all is an app still starting (a desktop window's page not yet loaded), not a wrong name.
        const text =
          known === ''
            ? `There is no tool called ${name} yet: the app offers no tools until its window has loaded. Try again in a moment.`
            : `There is no tool called ${name}. The tools are ${known}.`;
        return { content: [{ type: 'text', text }], isError: true };
      }
      return owner.call(name, args, context);
    },
    read: async uri => {
      if (!resourceOwners.has(uri)) {
        await resources();
      }
      return resourceOwners.get(uri)?.read(uri);
    },
    dispose: () => {
      for (const surface of surfaces) {
        surface.dispose?.();
      }
    }
  };
}
