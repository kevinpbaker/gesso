/**
 * The dev server's half of the agent bridge: MCP at `/__gesso/mcp`, or
 * the path the application asks for (`agentPath`).
 *
 * An agent such as Claude Code connects to an MCP server by URL, and
 * the dev server already has one. But the channels it should offer live
 * in the page's workers, and a server cannot reach a worker. The page
 * can, and it holds a socket to the server already, Vite's HMR
 * connection. So this relays: each JSON-RPC message an agent posts goes
 * down that socket to the page, `connectDevAgent` in `gesso-framework/agent`
 * answers it against the render worker, and the answer comes back up
 * and out as the HTTP response.
 *
 * MCP is spoken in the page rather than here, so this file imports
 * nothing from the framework and parses nothing but enough JSON to
 * know a request from a notification.
 *
 * Several tabs may be open. The newest to announce itself on this
 * machine answers, which is the one a person most likely means, and a tab that closes
 * hands back to the one before it. An agent that means another lists
 * them with `windows_list` and chooses one with `windows_use`, for its
 * own session's calls only.
 *
 * A few tools are the server's own: the component catalog, which the
 * checker reads here and which an agent should be able to read before
 * any page is open. Those are answered here, and listed alongside the
 * page's; so are the application's prompts, which are text it wrote and
 * need no page. Everything else still goes to the page.
 *
 * A page that cannot answer is said to be one, rather than let the
 * agent wait or wonder. The tools the page last listed are remembered
 * (across a restart too, given `memory`), so with no page open they are
 * still listed, and a call of one says no page is open to answer it.
 * And a page takes each request as it arrives (`received`), so one that
 * has gone quiet, a window hidden and paused by its browser, is said to
 * be in moments, not when the call would have timed out.
 *
 * It answers the machine it runs on. A dev server listening on the
 * network (`--host`) is there for a phone to open the page, not for
 * anyone near to operate the app, so a request from another machine is
 * refused unless it carries the token the application set
 * (`agentToken`). See `cameFrom`.
 */

/** The path an agent is pointed at, unless the application names its own. */
export const AGENT_PATH = '/__gesso/mcp';

/**
 * What the dev server prints when it starts: the endpoint, which any
 * MCP client connects to, and the line to add it in the agents most
 * used from a terminal.
 */
export function connectLines(name: string, url: string): string {
  return [
    `  ➜  Agents:  ${url}  (MCP, as ${name})`,
    `             claude mcp add --transport http ${name} ${url}`,
    `             codex mcp add ${name} --url ${url}`,
    `             gemini mcp add --transport http ${name} ${url}`
  ].join('\n');
}

/** What a request from another machine is told when the application has set no token. */
const ELSEWHERE =
  'The agent endpoint answers agents on the machine the dev server runs on. To let one on another machine in, set ' +
  'agentToken in the options of gesso() in the Vite config, and have the agent send it: Authorization: Bearer <token>.';

/**
 * What the dev server adds under `connectLines` when it listens on the
 * network: who the endpoint answers there.
 */
export function networkLine(token: string | undefined): string {
  return token === undefined || token === ''
    ? '             On this machine only. For an agent on another one, set agentToken (see gesso-vite-plugin).'
    : '             From another machine, with the header Authorization: Bearer <agentToken>.';
}

/** The HMR events, as `connectDevAgent` names them. */
export const EVENTS = {
  ready: 'gesso:agent:ready',
  request: 'gesso:agent:request',
  /** The page has a request and is answering it. */
  received: 'gesso:agent:received',
  response: 'gesso:agent:response'
} as const;

/** The part of a Vite HMR client this uses. */
export interface BridgeClient {
  /** The WebSocket under it, whose connection says which machine the page is on. */
  readonly socket?: unknown;
  send(event: string, payload?: unknown): void;
}

/** The part of `server.ws` this uses. */
export interface BridgeSocket {
  on(event: string, listener: (data: never, client: BridgeClient) => void): void;
}

/** A request as Connect hands it over, read without Node's types. */
export interface BridgeRequest {
  readonly method?: string;
  readonly url?: string;
  readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>;
  /** The connection it came over: which machine sent it. */
  readonly socket?: { readonly remoteAddress?: string; readonly localAddress?: string } | null;
  on(event: 'data', listener: (chunk: { toString(): string }) => void): unknown;
  on(event: 'end' | 'error' | 'close', listener: () => void): unknown;
}

/** A response as Connect hands it over. */
export interface BridgeResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
  /** Writes part of a body and keeps the response open: an event stream's. */
  write?(chunk: string): unknown;
}

export interface AgentBridgeOptions {
  /**
   * How long a call may take before the agent is told it timed out, in
   * milliseconds (default 130 000): a command marked `@confirm` waits
   * for a person, and people are slow.
   */
  timeoutMs?: number;
  /** Tools the server answers itself, page or no page. */
  local?: LocalTools;
  /**
   * Whether a tool may be called now: undefined to let it through, or
   * what the agent is told instead, as the tool's error. An application
   * that charges for its agents on some projects refuses here, on the
   * server, before the call reaches the page or its own tools.
   */
  gate?: (tool: string, args: Readonly<Record<string, unknown>> | undefined) => string | undefined;
  /**
   * How long a page that says it takes requests may go without taking
   * one, in milliseconds (default 10 000), before the agent is told it
   * has gone quiet.
   */
  receiveTimeoutMs?: number;
  /**
   * How long, in milliseconds (default 30 000), a tool's call waits for
   * the page to come back when it went away a moment before: reloaded,
   * as a page does when the application's source changes under it. A
   * call the page went before answering is sent to it again, once, if it
   * had not taken it or the tool is marked read-only.
   */
  reloadWaitMs?: number;
  /** Where what the page last listed is kept, so a restarted server still lists its tools. */
  memory?: PageMemory;
  /** The paths MCP is answered at (default `AGENT_PATH` alone). */
  paths?: readonly string[];
  /**
   * What a request from another machine must carry, as `Authorization:
   * Bearer <token>`. Without it, only this machine is answered. A request
   * from this machine needs none either way.
   */
  token?: string;
  /**
   * The name an agent is told this server has, page or no page: the one
   * the dev server prints to connect with. Without it, `gesso` until a
   * page answers, then the page's title.
   */
  name?: string;
  /** The version the server says it has, page or no page. Without it, what the page says, or `0.0.0` until one answers. */
  version?: string;
}

/**
 * How to operate a Gesso app, as `gesso-framework/agent`'s
 * `OPERATE_INSTRUCTIONS`, which the page tells an agent itself. Said
 * here only while no page has ever answered, with what is missing.
 */
export const OPERATE_BEFORE_PAGE =
  'No window of the app has been opened from this dev server yet, so only the tools the server answers itself are ' +
  "listed. Once the app is open in a browser, its channels are offered as tools: read a channel's <channel>_view " +
  'first, a command answers with the view after it, a read-only query reads without changing the screen, and ' +
  'ui_snapshot with ui_press, ui_type, ui_focus and ui_key operate the screen as the person would.';

/** What a page last told an agent about itself: its tools, and its instructions. */
export interface RememberedPage {
  readonly tools: readonly { readonly name: string }[];
  readonly instructions?: string;
}

/** Keeps what a page last listed beyond one bridge: across a dev server's restarts. */
export interface PageMemory {
  read(): RememberedPage | undefined;
  write(page: RememberedPage): void;
}

/** Tools the dev server answers without the page: see the file's comment. */
export interface LocalTools {
  /** Each in the shape MCP's `tools/list` returns. */
  readonly tools: readonly { readonly name: string }[];
  /** Answers one, in the shape MCP's `tools/call` returns. */
  call(name: string, args: Readonly<Record<string, unknown>> | undefined): Promise<unknown>;
  /** Added to what the page tells an agent when it connects. */
  readonly instructions?: string;
  /** The application's prompts, answered here whether or not a page is open. */
  readonly prompts?: readonly DevPrompt[];
  /**
   * Why a call of one of the page's tools should not be sent, or
   * undefined to send it: what the server knows and the page does not,
   * such as the inputs a component requires. Asked before relaying.
   */
  check?(name: string, args: Readonly<Record<string, unknown>> | undefined): Promise<string | undefined> | undefined;
}

/** A prompt the application offers, as `gesso-framework/agent`'s `AgentPrompt`: its message, `{{name}}` for each argument. */
export interface DevPrompt {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly arguments?: readonly {
    readonly name: string;
    readonly description?: string;
    readonly required?: boolean;
  }[];
  readonly text: string;
}

/** `prompts/list` and `prompts/get` answered from the application's prompts, as the framework's MCP server answers them. */
function answerPrompt(
  id: string | number,
  method: string,
  params: Record<string, unknown>,
  prompts: readonly DevPrompt[]
): unknown {
  if (method === 'prompts/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { prompts: prompts.map(({ text: _text, ...listed }) => listed) }
    };
  }
  const prompt = prompts.find(p => p.name === params.name);
  const refuse = (message: string) => ({
    jsonrpc: '2.0',
    id,
    error: { code: -32602, message }
  });
  if (prompt === undefined) {
    const names = prompts.map(p => p.name);
    return refuse(
      `There is no prompt ${String(params.name)}.${names.length === 0 ? '' : ` The prompts are ${names.join(', ')}.`}`
    );
  }
  const args = params.arguments;
  const given =
    typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  const missing = (prompt.arguments ?? []).filter(
    a => a.required === true && (given[a.name] === undefined || String(given[a.name]).trim() === '')
  );
  if (missing.length > 0) {
    return refuse(`The prompt ${prompt.name} needs ${missing.map(a => a.name).join(' and ')}.`);
  }
  const text = prompt.text.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, key: string) =>
    given[key] === undefined ? '' : String(given[key])
  );
  return {
    jsonrpc: '2.0',
    id,
    result: {
      ...(prompt.description === undefined ? {} : { description: prompt.description }),
      messages: [{ role: 'user', content: { type: 'text', text } }]
    }
  };
}

export interface AgentBridge {
  /** Connect middleware: answers its paths (`AgentBridgeOptions.paths`), passes everything else on. */
  middleware(request: BridgeRequest, response: BridgeResponse, next: () => void): void;
  /** Whether a page has announced itself. */
  readonly connected: boolean;
}

/**
 * The dev server's tools for choosing which window of the app answers,
 * when the app is open in more than one. Without a choice, the newest
 * window answers.
 */
export const WINDOW_TOOLS = [
  {
    name: 'windows_list',
    title: "List the app's windows",
    description:
      'Every browser window or tab that has the app open from this dev server, numbered, with its title and address, ' +
      'and which one answers your calls. The newest on this machine answers unless you choose another with windows_use.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'windows_use',
    title: 'Choose a window',
    description:
      "Sends your calls to one window of the app, by its number in windows_list, until it closes. Other agents' " +
      'calls are not affected. Example: {"window": 2}.',
    inputSchema: {
      type: 'object',
      properties: {
        window: {
          type: 'number',
          description: 'The number windows_list gave the window.'
        }
      },
      required: ['window'],
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  }
] as const;

/** The most agent sessions remembered at once; the oldest is forgotten first. */
const MAX_SESSIONS = 256;

/**
 * The `_meta` key that names the agent on a call relayed to the page,
 * as `gesso-framework/agent`'s `AGENT_META`: the page shows it to the
 * person when it asks them to approve a command.
 */
export const AGENT_META = 'gesso/agent';

/**
 * The `_meta` key that asks for a tool's answer as data too, as
 * `gesso-framework/agent`'s `STRUCTURED_META`: the server's own tools
 * list no `outputSchema`, so without it they answer in words alone.
 */
export const STRUCTURED_META = 'gesso/structured';

/** A tool's answer without its data. */
function inWords(result: unknown): unknown {
  if (typeof result !== 'object' || result === null || !('structuredContent' in result)) return result;
  const { structuredContent: _data, ...words } = result;
  return words;
}

/**
 * The `_meta` key that names the agent's session on a call relayed to
 * the page, as `gesso-framework/agent`'s `AGENT_SESSION_META`: the page
 * answers a screen action with what changed since that session last
 * read the screen.
 */
export const AGENT_SESSION_META = 'gesso/session';

/**
 * A call's params with the agent its session began as, and the session,
 * and never what the agent put there itself: the page trusts these
 * keys, so only the bridge writes them.
 */
function withAgent(
  params: Record<string, unknown>,
  agent: string | undefined,
  session?: string
): Record<string, unknown> {
  const meta = {
    ...(typeof params._meta === 'object' && params._meta !== null ? params._meta : {})
  } as Record<string, unknown>;
  delete meta[AGENT_META];
  delete meta[AGENT_SESSION_META];
  if (agent !== undefined && agent !== '') meta[AGENT_META] = agent;
  if (session !== undefined && session !== '') meta[AGENT_SESSION_META] = session;
  return { ...params, _meta: meta };
}

/** What a request sent to a page that went away is answered with, before it is said to the agent. */
const PAGE_GONE = Symbol('page gone');
/** What `ask` resolves with when the page went before answering: whether it had taken the request. */
const GONE = Symbol('gone before answering');
interface Gone {
  readonly [GONE]: { readonly taken: boolean };
}
const isGone = (answer: unknown): answer is Gone => typeof answer === 'object' && answer !== null && GONE in answer;

/** Whether an address is this machine's own loopback one, as a socket or a proxy writes it: `::1`, `127.0.0.1:52100`. */
function isLoopback(address: string): boolean {
  const plain = address
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/^\[([^\]]*)\](?::\d+)?$/, '$1')
    .replace(/^::ffff:/i, '');
  return plain === '::1' || /^127(?:\.\d{1,3}){3}(?::\d+)?$/.test(plain);
}

/**
 * Whether a connection is from this machine: over its loopback address,
 * or from the very address it was made to. One that does not say where it
 * is from is not.
 */
function isOwnMachine(socket: BridgeRequest['socket']): boolean {
  const from = socket?.remoteAddress;
  return from !== undefined && from !== '' && (isLoopback(from) || from === socket?.localAddress);
}

/**
 * Which machine a request came from: `'here'`, or `'elsewhere'`. A tunnel
 * or a proxy on this machine makes the connection itself, and says in a
 * header whom it speaks for, so those have to be this machine too.
 */
export function cameFrom(request: Pick<BridgeRequest, 'headers' | 'socket'>): 'here' | 'elsewhere' {
  const header = (name: string): string => [request.headers[name] ?? []].flat().join(',');
  const speaksFor = [
    ...`${header('x-forwarded-for')},${header('x-real-ip')}`.split(','),
    ...Array.from(header('forwarded').matchAll(/for=("[^"]*"|[^;,\s]*)/gi), match => match[1]!)
  ].filter(address => address.trim() !== '');
  return isOwnMachine(request.socket) && speaksFor.every(isLoopback) ? 'here' : 'elsewhere';
}

/** Whether a page is open in a browser on this machine, as far as its socket says. */
function isLocalPage(page: BridgeClient): boolean {
  // Vite gives the WebSocket and not the request it began as; `ws` keeps the connection on it.
  const connection = (page.socket as { _socket?: BridgeRequest['socket'] } | null | undefined)?._socket;
  return isOwnMachine(connection);
}

/** Whether two strings are the same, taking as long however early they differ. */
function sameText(a: string, b: string): boolean {
  let differs = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) differs |= (a.charCodeAt(i % Math.max(a.length, 1)) || 0) ^ b.charCodeAt(i);
  return differs === 0;
}

export function createAgentBridge(socket: BridgeSocket, options: AgentBridgeOptions = {}): AgentBridge {
  const timeoutMs = options.timeoutMs ?? 130_000;
  const receiveTimeoutMs = options.receiveTimeoutMs ?? 10_000;
  const reloadWaitMs = options.reloadWaitMs ?? 30_000;
  const local = options.local;
  const paths = new Set(options.paths ?? [AGENT_PATH]);
  const localNames = new Set(local?.tools.map(tool => tool.name) ?? []);
  /** Pages that announced themselves, newest last. */
  const pages: BridgeClient[] = [];
  const pending = new Map<
    number,
    {
      readonly page: BridgeClient;
      readonly resolve: (response: unknown) => void;
      received?: () => void;
    }
  >();
  /** When the last page went, so a call made while it reloads waits for it; 0 while one is open. */
  let goneAt = 0;
  /** What waits for a page to come back: each is told when one does. */
  const arrivals = new Set<() => void>();
  /** Whether a page is back within `ms`: at once if one is open. */
  const pageBack = (ms: number): Promise<boolean> =>
    pages.length > 0
      ? Promise.resolve(true)
      : new Promise(resolve => {
          const arrived = () => {
            clearTimeout(timer);
            arrivals.delete(arrived);
            resolve(true);
          };
          const timer = setTimeout(() => {
            arrivals.delete(arrived);
            resolve(false);
          }, ms);
          arrivals.add(arrived);
        });
  /** How long a call made now still waits for a page that went a moment ago: 0 when none went lately, or one is open. */
  const reloading = (): number =>
    pages.length > 0 || goneAt === 0 ? 0 : Math.max(0, goneAt + reloadWaitMs - Date.now());
  /** The tools the page marked read-only: a call of one that a reload cut off is sent again. */
  const readOnly = new Set<string>();
  /** Each window's number, which it keeps across reloads, and what it last said it was. */
  const windows = new WeakMap<
    BridgeClient,
    { readonly number: number; readonly title: string; readonly url: string }
  >();
  let opened = 0;
  /** The window each session chose (`windows_use`), while it is open. */
  const chosen = new Map<string, BridgeClient>();
  /**
   * The window that answers unless a session chose another: the newest open on this machine, else the newest. One
   * opened on a phone, or by anyone else on the network, answers only a session that chose it while there is one here.
   */
  const newest = (): BridgeClient | undefined => pages.findLast(isLocalPage) ?? pages.at(-1);
  /** The window a session's calls go to: the one it chose while that is open, else `newest`. */
  const pageFor = (session: string | undefined): BridgeClient | undefined => {
    const choice = session === undefined ? undefined : chosen.get(session);
    return choice !== undefined && pages.includes(choice) ? choice : newest();
  };
  /** Pages that say when they take a request: one that goes quiet is waited on only `receiveTimeoutMs`. */
  const receiving = new WeakSet<BridgeClient>();
  /** What a page last listed, said for it while none is open. */
  let remembered: {
    tools: readonly { readonly name: string }[];
    instructions?: string;
  } = options.memory?.read() ?? {
    tools: []
  };
  let next = 1;
  /** The agents connected, by the session id `initialize` gave each: the name each client gave itself. */
  const sessions = new Map<string, string>();
  /** The open event streams, each a session's, for what the server says unasked. */
  const streams = new Set<BridgeResponse>();
  /** Tells every open stream that the tools changed: a page with other tools has answered. */
  const toolsChanged = (): void => {
    const event = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })}\n\n`;
    for (const stream of streams) stream.write?.(event);
  };
  const startSession = (clientInfo: unknown): string => {
    const name = (clientInfo as { name?: unknown } | undefined)?.name;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(
      ''
    );
    sessions.set(id, typeof name === 'string' ? name : '');
    if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
    return id;
  };
  /**
   * How long each tool the page listed says it may wait, under MCP's
   * `_meta` as `gesso/waitsUpToMs` (gesso-framework's `WAITS_UP_TO`):
   * a call of one is given that long, and a moment more, where any other
   * is given `timeoutMs`.
   */
  const waits = new Map<string, number>();

  socket.on(EVENTS.ready, (data: { title?: unknown; url?: unknown } | undefined, client) => {
    const at = pages.indexOf(client);
    if (at >= 0) {
      pages.splice(at, 1);
    }
    pages.push(client);
    goneAt = 0;
    if (pages.length === 2 && at < 0) {
      toolsChanged();
    }
    windows.set(client, {
      number: windows.get(client)?.number ?? ++opened,
      title: typeof data?.title === 'string' ? data.title : '',
      url: typeof data?.url === 'string' ? data.url : ''
    });
    for (const arrived of arrivals) {
      arrived();
    }
    // What it offers, asked of it now rather than when an agent next
    // lists: kept, it is what is listed for it should it go.
    void relay({
      jsonrpc: '2.0',
      id: 'gesso:tools',
      method: 'tools/list',
      params: {}
    });
    void relay({
      jsonrpc: '2.0',
      id: 'gesso:initialize',
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'gesso-vite-plugin', version: '0' }
      }
    });
  });
  const dropPage = (_data: never, client: BridgeClient): void => {
    const at = pages.indexOf(client);
    if (at >= 0) {
      pages.splice(at, 1);
      // The window tools are listed only while there are several to choose from.
      if (pages.length === 1) toolsChanged();
      if (pages.length === 0) goneAt = Date.now();
    }
    // What was asked of a page that has gone (closed, or reloaded) is
    // never answered: said so now, so the agent asks again, rather than
    // when a tool that waits on purpose would have given up.
    for (const [id, waiting] of pending) {
      if (waiting.page === client) {
        pending.delete(id);
        waiting.resolve(PAGE_GONE);
      }
    }
  };
  // Vite 6 and later say a page's socket closed as `vite:client:disconnect`;
  // before, `vite:ws:disconnect`. Missed, a closed page stayed the one
  // asked, and an agent's every call went to a page that was not there.
  socket.on('vite:client:disconnect', dropPage);
  socket.on('vite:ws:disconnect', dropPage);
  socket.on(EVENTS.received, (data: { id: number }, client) => {
    receiving.add(client);
    const waiting = pending.get(data.id);
    if (waiting?.page === client) waiting.received?.();
  });
  socket.on(EVENTS.response, (data: { id: number; response: unknown }, client) => {
    const waiting = pending.get(data.id);
    // From the page that was asked, and no other.
    if (waiting?.page === client) {
      pending.delete(data.id);
      waiting.resolve(data.response);
    }
  });

  /**
   * The answer the server gives itself, or undefined to relay. A call
   * to one of its own tools is always answered here; with no page open,
   * so are the handshake and the listings, so an agent connected before
   * the page still reads the catalog, and still sees the page's tools,
   * as it last listed them, each saying no page is open to answer it.
   */
  /**
   * A page tool's call refused here by `LocalTools.check`, as the answer
   * it resolves to, or to undefined to relay it. Undefined itself when
   * there is nothing to ask, so a call that is not checked is relayed at
   * once, as before there were checks.
   */
  const refusal = (message: unknown): Promise<unknown> | undefined => {
    const request = asRequest(message);
    if (request === undefined || request.method !== 'tools/call' || typeof request.params.name !== 'string') {
      return undefined;
    }
    const asked = local?.check?.(
      request.params.name,
      request.params.arguments as Readonly<Record<string, unknown>> | undefined
    );
    return asked?.then(said => (said === undefined ? undefined : failed(request.id, said)));
  };

  const answerHere = (message: unknown, session?: string): Promise<unknown> | undefined => {
    const request = asRequest(message);
    if (request === undefined) {
      return undefined;
    }
    const { id, method, params } = request;
    if (method === 'tools/call' && (params.name === 'windows_list' || params.name === 'windows_use')) {
      return Promise.resolve(answerWindows(id, params, session));
    }
    if (method === 'prompts/list' || method === 'prompts/get') {
      return Promise.resolve(answerPrompt(id, method, params, local?.prompts ?? []));
    }
    if (method === 'tools/call' && typeof params.name === 'string' && options.gate !== undefined) {
      const refused = options.gate(params.name, params.arguments as Readonly<Record<string, unknown>> | undefined);
      if (refused !== undefined) {
        return Promise.resolve(failed(id, refused));
      }
    }
    if (
      local !== undefined &&
      method === 'tools/call' &&
      typeof params.name === 'string' &&
      localNames.has(params.name)
    ) {
      const args = params.arguments as Readonly<Record<string, unknown>> | undefined;
      const data = (params._meta as Record<string, unknown> | null | undefined)?.[STRUCTURED_META] === true;
      return local.call(params.name, args).then(result => ({
        jsonrpc: '2.0',
        id,
        result: data ? result : inWords(result)
      }));
    }
    if (pages.length > 0) {
      return undefined;
    }
    const pageTools = remembered.tools.filter(tool => !localNames.has(tool.name));
    // The handshake is answered with no page open whatever else is, so an agent connected first is not refused.
    if (local === undefined && pageTools.length === 0 && method !== 'initialize') {
      return undefined;
    }
    const instructions = [remembered.instructions ?? OPERATE_BEFORE_PAGE, local?.instructions].filter(
      (text): text is string => text !== undefined && text !== ''
    );
    switch (method) {
      case 'initialize':
        return Promise.resolve({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
            capabilities: {
              tools: { listChanged: true },
              resources: {},
              ...((local?.prompts ?? []).length === 0 ? {} : { prompts: {} })
            },
            serverInfo: { name: options.name ?? 'gesso', version: options.version ?? '0.0.0' },
            ...(instructions.length === 0 ? {} : { instructions: instructions.join('\n\n') })
          }
        });
      case 'tools/list':
        return Promise.resolve({
          jsonrpc: '2.0',
          id,
          result: { tools: [...(local?.tools ?? []), ...pageTools] }
        });
      case 'tools/call':
        if (typeof params.name === 'string' && pageTools.some(tool => tool.name === params.name)) {
          return Promise.resolve(
            failed(
              id,
              `No window of the app is open to answer ${params.name}: it was closed, or it is reloading (a page ` +
                'that lost the dev server reconnects when it comes back). Open the app from this dev server, or ' +
                `bring its window forward and reload it if it is blank, then call ${params.name} again.`
            )
          );
        }
        return undefined;
      case 'ping':
        return Promise.resolve({ jsonrpc: '2.0', id, result: {} });
      case 'resources/list':
        return Promise.resolve({
          jsonrpc: '2.0',
          id,
          result: { resources: [] }
        });
      case 'resources/templates/list':
        return Promise.resolve({
          jsonrpc: '2.0',
          id,
          result: { resourceTemplates: [] }
        });
      default:
        return undefined;
    }
  };

  /** `windows_list` and `windows_use`, answered here: the server is what knows the windows. */
  const answerWindows = (
    id: string | number,
    params: Record<string, unknown>,
    session: string | undefined
  ): unknown => {
    const ok = (text: string) => ({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text }], isError: false }
    });
    const listed = pages.map(page => ({ page, ...windows.get(page)! })).sort((a, b) => a.number - b.number);
    const yours = pageFor(session);
    if (params.name === 'windows_list') {
      if (listed.length === 0) return ok('No window of the app is open. Open it in a browser from this dev server.');
      return ok(
        listed
          .map(
            ({ page, number, title, url }) =>
              `${number}. ${JSON.stringify(title || '(untitled)')} ${url}` +
              `${page === pages[pages.length - 1] ? ' (newest)' : ''}${page.socket !== undefined && !isLocalPage(page) ? ' (on another machine)' : ''}${page === yours ? ' (answers your calls)' : ''}`
          )
          .join('\n')
      );
    }
    const wanted = (params.arguments as { window?: unknown } | undefined)?.window;
    const found = listed.find(entry => entry.number === wanted);
    if (found === undefined) {
      return failed(
        id,
        `There is no window ${String(wanted)}. ${listed.length === 0 ? 'None is open.' : `The windows are ${listed.map(entry => entry.number).join(', ')}; windows_list says which is which.`}`
      );
    }
    if (session === undefined) {
      return failed(id, 'Choosing a window needs a session: send the Mcp-Session-Id that initialize gave.');
    }
    chosen.set(session, found.page);
    return ok(
      `Your calls now go to window ${found.number}, ${JSON.stringify(found.title || '(untitled)')}, until it closes.`
    );
  };

  /**
   * Relays a request to the page, as `ask` does. A page that goes before
   * it answers has most often reloaded: waited for, a call it had not
   * taken (or one that only reads) is sent to it again, once; else the
   * agent is told what to check before calling again.
   */
  const relay = async (message: unknown, session?: string): Promise<unknown> => {
    const first = await ask(message, session);
    if (!isGone(first)) {
      return first;
    }
    const request = asRequest(message);
    const tool =
      request?.method === 'tools/call' && typeof request.params.name === 'string' ? request.params.name : null;
    const back = request !== undefined && (await pageBack(reloadWaitMs));
    if (back && (!first[GONE].taken || tool === null || readOnly.has(tool))) {
      const again = await ask(message, session);
      if (!isGone(again)) {
        return again;
      }
    } else if (back && tool !== null) {
      return failed(
        request!.id,
        `The page reloaded while it ran ${tool} (the application's source changed under it), so it may or may not ` +
          `have done it. The page is back: look at what ${tool} would have changed, and call it again if it did not.`
      );
    }
    return rpcError(message, -32001, 'The page closed before it answered (it may have reloaded); call again.');
  };

  const ask = (message: unknown, session?: string): Promise<unknown> => {
    const page = pageFor(session)!;
    let taken = false;
    const id = next++;
    const request = asRequest(message);
    const tool =
      request?.method === 'tools/call' && typeof request.params.name === 'string' ? request.params.name : null;
    const called = tool === null ? undefined : waits.get(tool);
    const limit = called === undefined ? timeoutMs : Math.max(timeoutMs, called + 10_000);
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve(rpcError(message, -32001, `The page did not answer within ${Math.round(limit / 1000)} seconds.`));
      }, limit);
      // A page that takes requests and has not taken this one is not
      // running: a window hidden or minimised, which its browser pauses,
      // or one stuck. Said in moments, rather than at the limit.
      const quiet = receiving.has(page)
        ? setTimeout(() => {
            pending.delete(id);
            clearTimeout(timer);
            const text =
              `The app's window did not take ${tool ?? 'the request'} within ${Math.round(receiveTimeoutMs / 1000)} ` +
              'seconds: it is most likely hidden or minimised, and paused by its browser, or it is stuck. Bring the ' +
              `window forward (reload it if it is blank), then call ${tool ?? 'again'}${tool === null ? '' : ' again'}.`;
            resolve(
              request === undefined || tool === null ? rpcError(message, -32001, text) : failed(request.id, text)
            );
          }, receiveTimeoutMs)
        : undefined;
      pending.set(id, {
        page,
        received: () => {
          taken = true;
          clearTimeout(quiet);
        },
        resolve: response => {
          clearTimeout(timer);
          clearTimeout(quiet);
          if (response === PAGE_GONE) {
            resolve({ [GONE]: { taken } } satisfies Gone);
            return;
          }
          if (request?.method === 'tools/list') {
            noteWaits(response);
            remember({ tools: listed(response) });
          }
          if (request?.method === 'initialize') {
            const instructions = (response as { result?: { instructions?: unknown } } | null)?.result?.instructions;
            remember({
              instructions: typeof instructions === 'string' ? instructions : undefined
            });
          }
          resolve(response);
        }
      });
      page.send(EVENTS.request, { id, message });
    });
  };

  /** Keeps what a page said of itself, for while none is open. */
  const remember = (part: {
    tools?: readonly { readonly name: string }[];
    instructions?: string | undefined;
  }): void => {
    const instructions = 'instructions' in part ? part.instructions : remembered.instructions;
    const now = {
      tools: part.tools ?? remembered.tools,
      ...(instructions === undefined ? {} : { instructions })
    };
    if (JSON.stringify(now) === JSON.stringify(remembered)) {
      return;
    }
    const names = (page: { tools: readonly { readonly name: string }[] }) => page.tools.map(tool => tool.name).join();
    if (names(now) !== names(remembered)) {
      toolsChanged();
    }
    remembered = now;
    try {
      options.memory?.write(now);
    } catch {
      // Kept in memory still; only a restart forgets it.
    }
  };

  const noteWaits = (response: unknown): void => {
    const tools = (response as { result?: { tools?: unknown } } | null)?.result?.tools;
    if (!Array.isArray(tools)) {
      return;
    }
    for (const tool of tools as {
      name?: unknown;
      _meta?: Record<string, unknown>;
      annotations?: { readOnlyHint?: unknown };
    }[]) {
      const wait = tool._meta?.['gesso/waitsUpToMs'];
      if (typeof tool.name === 'string' && typeof wait === 'number') {
        waits.set(tool.name, wait);
      }
      if (typeof tool.name === 'string' && tool.annotations?.readOnlyHint === true) {
        readOnly.add(tool.name);
      }
    }
  };

  // A server started again (its own code changed, or a host renewed it) under a page that is coming back: its
  // calls wait for the page as they would for one that reloaded, rather than being told at once none is open,
  // and a tool that waits on purpose waits as long as it says, as it would with the page there.
  if (remembered.tools.length > 0) {
    goneAt = Date.now();
    noteWaits({ result: { tools: remembered.tools } });
  }

  return {
    get connected() {
      return pages.length > 0;
    },
    middleware(request, response, next) {
      if (!paths.has(request.url?.split('?')[0] ?? '')) {
        next();
        return;
      }
      // An agent is not a browser and sends no Origin. A page that does
      // could be any site the person has open, reaching for a server on
      // their own machine; the transport says to refuse it.
      if (request.headers.origin !== undefined) {
        send(response, 403, 'text/plain', 'The agent endpoint does not take requests from browser pages.');
        return;
      }
      if (cameFrom(request) === 'elsewhere') {
        if (options.token === undefined || options.token === '') {
          send(response, 403, 'text/plain', ELSEWHERE);
          return;
        }
        const given = request.headers.authorization;
        if (!sameText(typeof given === 'string' ? given : '', `Bearer ${options.token}`)) {
          response.setHeader('www-authenticate', 'Bearer');
          send(response, 401, 'text/plain', 'An agent on another machine sends the agentToken as a bearer token.');
          return;
        }
      }
      const sessionHeader = request.headers['mcp-session-id'];
      const sessionId = typeof sessionHeader === 'string' ? sessionHeader : undefined;
      if (request.method === 'DELETE' && sessionId !== undefined) {
        sessions.delete(sessionId);
        send(response, 204);
        return;
      }
      // The stream for what the server says unasked: that the tools changed, when a page with other tools answers.
      const accept = request.headers.accept;
      if (
        request.method === 'GET' &&
        sessionId !== undefined &&
        sessions.has(sessionId) &&
        response.write !== undefined &&
        (typeof accept === 'string' ? accept : (accept ?? []).join(',')).includes('text/event-stream')
      ) {
        response.statusCode = 200;
        response.setHeader('content-type', 'text/event-stream');
        response.setHeader('cache-control', 'no-cache');
        response.setHeader('mcp-session-id', sessionId);
        response.write(': gesso\n\n');
        streams.add(response);
        request.on('close', () => streams.delete(response));
        return;
      }
      if (request.method !== 'POST') {
        response.setHeader('allow', 'POST, DELETE');
        send(response, 405, 'text/plain', 'POST JSON-RPC messages here.');
        return;
      }
      let body = '';
      request.on('data', chunk => {
        body += chunk.toString();
      });
      request.on('end', () => {
        let message: unknown;
        try {
          message = JSON.parse(body);
        } catch {
          send(response, 400, 'application/json', JSON.stringify(rpcError(null, -32700, 'The body is not JSON.')));
          return;
        }
        const notification = typeof message === 'object' && message !== null && !('id' in message);
        // `initialize` begins a session, so a call can say which agent made it; anything else names its session.
        const asked = asRequest(message);
        if (asked?.method === 'initialize') {
          const id = startSession(asked.params.clientInfo);
          response.setHeader('mcp-session-id', id);
        } else if (asked?.method === 'tools/call') {
          const known = sessionId !== undefined && sessions.has(sessionId) ? sessionId : undefined;
          message = {
            ...(message as object),
            params: withAgent(asked.params, sessions.get(sessionId ?? ''), known)
          };
        }
        // A page that went a moment ago is most often reloading: a tool's call waits for it, rather than being told
        // none is open. What it listed is said for it meanwhile. A tool that waits on purpose (for the person, say)
        // waits for it as long as it would wait anyway: a page coming back is one more thing it waits on.
        const called =
          asked?.method === 'tools/call' && typeof asked.params.name === 'string' ? asked.params.name : null;
        const waiting = called === null || reloading() === 0 ? 0 : Math.max(reloading(), waits.get(called) ?? 0);
        const go = () => {
          const own = answerHere(message, sessionId);
          if (own !== undefined) {
            void own.then(answer => send(response, 200, 'application/json', JSON.stringify(answer)));
            return;
          }
          if (pages.length === 0) {
            if (notification) {
              send(response, 202);
              return;
            }
            send(
              response,
              200,
              'application/json',
              JSON.stringify(
                rpcError(
                  message,
                  -32000,
                  'No page is running the application. Open it in a browser from this dev server; the agent bridge ' +
                    'runs in the page, because that is where the channels are.'
                )
              )
            );
            return;
          }
          const relayed = () =>
            relay(message, sessionId).then(answer =>
              withWindowTools(
                message,
                named(
                  message,
                  local === undefined ? answer : mergeLocal(message, answer, local),
                  options.name,
                  options.version
                ),
                pages.length > 1
              )
            );
          const checking = refusal(message);
          void (checking === undefined ? relayed() : checking.then(refused => refused ?? relayed())).then(answer => {
            if (answer === null || answer === undefined) {
              send(response, 202);
            } else {
              send(response, 200, 'application/json', JSON.stringify(answer));
            }
          });
        };
        // At once when nothing is waited for, as before: the page may go in the meantime.
        if (waiting > 0) void pageBack(waiting).then(go);
        else go();
      });
    }
  };
}

function send(response: BridgeResponse, status: number, type?: string, body?: string): void {
  response.statusCode = status;
  if (type !== undefined) {
    response.setHeader('content-type', type);
  }
  response.end(body);
}

/** A tool call that could not be made, as MCP says one: a result marked as an error, which the agent reads. */
function failed(id: string | number | null, text: string): unknown {
  return {
    jsonrpc: '2.0',
    id,
    result: { content: [{ type: 'text', text }], isError: true }
  };
}

/** The tools a page's `tools/list` answer lists, or none. */
function listed(response: unknown): readonly { readonly name: string }[] {
  const tools = (response as { result?: { tools?: unknown } } | null)?.result?.tools;
  return Array.isArray(tools)
    ? (tools as unknown[]).filter(
        (tool): tool is { name: string } => typeof (tool as { name?: unknown })?.name === 'string'
      )
    : [];
}

function rpcError(message: unknown, code: number, text: string): unknown {
  const id = (message as { id?: unknown } | null)?.id;
  return {
    jsonrpc: '2.0',
    id: typeof id === 'string' || typeof id === 'number' ? id : null,
    error: { code, message: text }
  };
}

/**
 * What the shell module gets in a dev server: the app, handed to the
 * page's half of the bridge once `gesso-framework/agent` has loaded.
 * Loaded on demand, so the page pays for it only in development.
 */
export const SHELL_BRIDGE = `function __gessoAgent(app) {
  if (typeof app.useWebMcp === 'function') {
    // A single-thread builder: on by default here, as \`webmcp: true\`
    // is for createApp, and a later useWebMcp(false) still decides.
    app.useWebMcp(true);
  }
  if (import.meta.hot) {
    void import('gesso-framework/agent').then(({ connectDevAgent }) => connectDevAgent(app, import.meta.hot));
  }
  return app;
}
`;

/** A JSON-RPC request, with an id and params, or undefined for anything else. */
function asRequest(
  message: unknown
): { id: string | number; method: string; params: Record<string, unknown> } | undefined {
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return undefined;
  }
  const { id, method, params } = message as {
    id?: unknown;
    method?: unknown;
    params?: unknown;
  };
  if ((typeof id !== 'string' && typeof id !== 'number') || typeof method !== 'string') {
    return undefined;
  }
  return {
    id,
    method,
    params: typeof params === 'object' && params !== null ? (params as Record<string, unknown>) : {}
  };
}

/**
 * A `tools/list` answer with the window tools after everything else,
 * while more than one window is open: with one, they would only cost an
 * agent context. They answer whether listed or not.
 */
function withWindowTools(message: unknown, answer: unknown, several: boolean): unknown {
  const result = (answer as { result?: Record<string, unknown> } | null)?.result;
  if (!several || result === undefined || asRequest(message)?.method !== 'tools/list' || !Array.isArray(result.tools)) {
    return answer;
  }
  return {
    ...(answer as object),
    result: { ...result, tools: [...result.tools, ...WINDOW_TOOLS] }
  };
}

/**
 * A page's `initialize` answer under the name the dev server printed and
 * the version it was given, so neither changes when a page connects, and saying
 * that the tools can change, which the server's event stream says.
 */
function named(message: unknown, answer: unknown, name: string | undefined, version: string | undefined): unknown {
  const result = (answer as { result?: Record<string, unknown> } | null)?.result;
  if (result === undefined || asRequest(message)?.method !== 'initialize') {
    return answer;
  }
  const serverInfo = typeof result.serverInfo === 'object' && result.serverInfo !== null ? result.serverInfo : {};
  const capabilities = (
    typeof result.capabilities === 'object' && result.capabilities !== null ? result.capabilities : {}
  ) as Record<string, Record<string, unknown>>;
  return {
    ...(answer as object),
    result: {
      ...result,
      capabilities: {
        ...capabilities,
        tools: { ...capabilities.tools, listChanged: true }
      },
      serverInfo: {
        ...serverInfo,
        ...(name === undefined ? {} : { name }),
        ...(version === undefined ? {} : { version })
      }
    }
  };
}

/**
 * The page's answer with the server's own tools in it: listed after the
 * page's, and the instructions joined, so an agent sees one server.
 */
function mergeLocal(message: unknown, answer: unknown, local: LocalTools): unknown {
  const method = asRequest(message)?.method;
  const result = (answer as { result?: Record<string, unknown> } | null)?.result;
  if (result === undefined || (method !== 'tools/list' && method !== 'initialize')) {
    return answer;
  }
  if (method === 'tools/list' && Array.isArray(result.tools)) {
    const taken = new Set((result.tools as { name?: unknown }[]).map(tool => tool.name));
    const added = local.tools.filter(tool => !taken.has(tool.name));
    return {
      ...(answer as object),
      result: { ...result, tools: [...result.tools, ...added] }
    };
  }
  if (method === 'initialize') {
    const given = typeof result.instructions === 'string' ? `${result.instructions}\n\n` : '';
    const capabilities =
      typeof result.capabilities === 'object' && result.capabilities !== null ? result.capabilities : {};
    return {
      ...(answer as object),
      result: {
        ...result,
        ...((local.prompts ?? []).length === 0 ? {} : { capabilities: { ...capabilities, prompts: {} } }),
        ...(local.instructions === undefined ? {} : { instructions: `${given}${local.instructions}` })
      }
    };
  }
  return answer;
}
