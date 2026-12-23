import {
  FULL_GRANT,
  grantAllows,
  grantedSurface,
  PROTECTED_RESOURCE_PATH,
  protectedResourceMetadata,
  protectedResourceMetadataUrl,
  scopeOf,
  type AgentGrant,
  type McpOAuthOptions
} from './auth';
import type { AgentCallContext, AgentSurfaceChange, AgentSurfaceLike } from './AgentSurface';

/**
 * An agent surface, served over the Model Context Protocol.
 *
 * Two layers. `handleMcpMessage` answers one JSON-RPC message and knows
 * nothing about how it arrived, which is all a stdio transport or a
 * relay needs. `mcpHandler` wraps it in MCP's Streamable HTTP
 * transport as a `fetch`-style function, `(Request) => Response`,
 * which is what `Bun.serve`, Deno, a service worker and every modern
 * Node server framework take, so the framework imports no server.
 *
 * What it implements is the part a channel needs: `initialize`, `ping`,
 * `tools/list`, `tools/call`, `resources/list` and `resources/read`,
 * and `prompts/list` and `prompts/get` for an application's prompts.
 * Responses are plain JSON rather than an event stream, which the
 * transport allows. The GET stream for server-initiated messages is
 * opened for a surface that can `watch`: a session that subscribed to a
 * resource hears `notifications/resources/updated` when its view
 * changes, and every session hears `notifications/tools/list_changed`;
 * the capabilities then say `subscribe` and `listChanged`. A surface
 * that cannot watch declines the stream with 405, as the transport
 * allows.
 *
 * `mcpHandler` keeps sessions, as the transport describes: `initialize`
 * is answered with an `Mcp-Session-Id`, the client sends it back on
 * every request after, and `DELETE` with it ends the session. A session
 * remembers the client's `clientInfo`, so an application can tell one
 * agent from another while a request runs (`McpHandlerOptions.around`).
 * A request without a session is still answered, as one from an unknown
 * caller. One naming a session the server does not know (ended, forgotten,
 * or begun before the app was opened again) is answered 404, as the
 * transport requires, so the client sends `initialize` again.
 */

/**
 * The `_meta` key on a relayed `tools/call` that names the agent, for a
 * relay that keeps the session and passes the message on (the dev
 * server's bridge to the page). Read only when the caller is not passed
 * in, so an agent talking to `mcpHandler` cannot name itself another.
 */
export const AGENT_META = 'gesso/agent';

/**
 * The `_meta` key on a relayed `tools/call` that names the MCP session
 * it belongs to, for the same relays as `AGENT_META`: the session an
 * action's answer is compared within (`AgentCallContext.session`).
 */
export const AGENT_SESSION_META = 'gesso/session';

/**
 * The `_meta` key on a `tools/call` that asks for a tool's answer as
 * data too: `{ "gesso/structured": true }`. Without it, a tool that lists
 * no `outputSchema` answers over MCP in words alone. Many clients hand
 * `structuredContent` to the model beside the text, or in its place, and
 * a check of 35 screens was 8 KB of words with 523 KB of data. A program
 * that reads the data (a test, a dev server) asks for it.
 */
export const STRUCTURED_META = 'gesso/structured';

/**
 * How to operate a Gesso application, told to every agent on
 * `initialize` after the application's own instructions. The tools say
 * what each one does; this says how they fit, which an agent otherwise
 * learns by calling them in the wrong order.
 */
export const OPERATE_INSTRUCTIONS =
  "To operate this app: read a channel's <channel>_view tool first. It holds what the app holds, which is what the " +
  'person sees. Each command tool answers with the view after it has taken effect, so there is no need to read it ' +
  'again; an answer that says the view is the same as before means the command had nothing to act on. A query tool ' +
  "(read-only, beside the commands) reads data without changing the person's screen; prefer it to a command that " +
  'filters or scrolls when all you want is to read. For anything no channel covers, ui_snapshot reads the screen as ' +
  'an outline (or one part of it), and ui_press, ui_type, ui_focus and ui_key act on it as the person would, each ' +
  'answering with what changed since the outline you last read. Some commands and controls ' +
  'ask the person first and wait for their answer; when they decline, do not ask again unless they say so.';

/** The protocol revisions this server speaks, newest first. */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;

export interface McpServerInfo {
  /** The name a client shows for this server. Defaults to `gesso`. */
  name?: string;
  version?: string;
  /** Told to the agent on connecting: what this application is, in a sentence or two. */
  instructions?: string;
  /**
   * Whether the agent is also told how to operate a Gesso application
   * (`OPERATE_INSTRUCTIONS`), after `instructions`. Default true; false
   * for a server whose tools are not an application's channels.
   */
  operate?: boolean;
  /**
   * Prompts the person can run in their agent, which most agents offer
   * as slash commands: the application's ways of working, ready to use,
   * so the person need not know how to ask for them.
   */
  prompts?: readonly AgentPrompt[];
}

/**
 * A prompt an application offers: a message to its agent, written once
 * and run by the person with what they fill in.
 *
 *   { name: 'draw_problem', description: 'Draw a diagram for a problem',
 *     arguments: [{ name: 'problem', required: true }],
 *     text: 'Draw a diagram for this problem: {{problem}}' }
 */
export interface AgentPrompt {
  /** How it is run: `draw_problem`, shown as `/draw_problem` in most agents. */
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  /** What the person fills in when they run it. */
  readonly arguments?: readonly {
    readonly name: string;
    readonly description?: string;
    readonly required?: boolean;
  }[];
  /** The message it sends, `{{name}}` standing for an argument's value, and for nothing where it is left out. */
  readonly text: string;
}

/** The prompts as MCP's `prompts/list` gives them: everything but their text. */
export function listedPrompts(prompts: readonly AgentPrompt[] = []): readonly Omit<AgentPrompt, 'text'>[] {
  return prompts.map(({ text: _text, ...listed }) => listed);
}

/**
 * A prompt as MCP's `prompts/get` gives it, with the arguments put in,
 * or why it cannot be: no such prompt, or an argument it needs left out.
 */
export function promptMessages(
  prompts: readonly AgentPrompt[] = [],
  name: unknown,
  args: unknown
): { readonly result: unknown } | { readonly error: string } {
  const prompt = prompts.find(p => p.name === name);
  if (prompt === undefined) {
    const names = prompts.map(p => p.name);
    return {
      error: `There is no prompt ${String(name)}.${names.length === 0 ? '' : ` The prompts are ${names.join(', ')}.`}`
    };
  }
  const given =
    typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  const missing = (prompt.arguments ?? []).filter(
    a => a.required === true && (given[a.name] === undefined || String(given[a.name]).trim() === '')
  );
  if (missing.length > 0)
    return {
      error: `The prompt ${prompt.name} needs ${missing.map(a => a.name).join(' and ')}.`
    };
  const text = prompt.text.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, key: string) =>
    given[key] === undefined ? '' : String(given[key])
  );
  return {
    result: {
      ...(prompt.description === undefined ? {} : { description: prompt.description }),
      messages: [{ role: 'user', content: { type: 'text', text } }]
    }
  };
}

type JsonRpcId = string | number;

interface JsonRpcRequest {
  readonly jsonrpc: '2.0';
  readonly id?: JsonRpcId;
  readonly method: string;
  readonly params?: Record<string, unknown>;
}

export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId | null; result: unknown }
  | {
      jsonrpc: '2.0';
      id: JsonRpcId | null;
      error: { code: number; message: string };
    };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
/** MCP's code for a resource that does not exist. */
const RESOURCE_NOT_FOUND = -32002;

/**
 * Answers one JSON-RPC message. Returns null for a notification, which
 * takes no answer, and never throws: a malformed message is answered
 * with the JSON-RPC error that says what was wrong with it.
 */
export async function handleMcpMessage(
  surface: AgentSurfaceLike,
  message: unknown,
  info: McpServerInfo = {},
  context?: AgentCallContext
): Promise<JsonRpcResponse | null> {
  if (!isRequest(message)) {
    return error(null, INVALID_REQUEST, 'Expected a JSON-RPC 2.0 request with a method.');
  }
  if (message.id === undefined) {
    // `notifications/initialized` and `notifications/cancelled` are the
    // ones a client sends. Neither needs anything from a server whose
    // every call answers before the next is read.
    return null;
  }
  const { id } = message;
  try {
    return await answerRequest(surface, id, message, info, context);
  } catch (failure) {
    // Never throws: whatever goes wrong reading a listing or a view is said as the JSON-RPC error for it.
    return error(id, INTERNAL_ERROR, failure instanceof Error ? failure.message : String(failure));
  }
}

/** One request answered: what `handleMcpMessage` does once it knows the message is a request, not a notification. */
async function answerRequest(
  surface: AgentSurfaceLike,
  id: JsonRpcId,
  message: JsonRpcRequest,
  info: McpServerInfo,
  context: AgentCallContext | undefined
): Promise<JsonRpcResponse> {
  const params = message.params ?? {};
  switch (message.method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      const version = MCP_PROTOCOL_VERSIONS.find(supported => supported === asked) ?? MCP_PROTOCOL_VERSIONS[0];
      return ok(id, {
        protocolVersion: version,
        capabilities: {
          tools: {},
          resources: {},
          ...((info.prompts ?? []).length === 0 ? {} : { prompts: {} })
        },
        serverInfo: {
          name: info.name ?? 'gesso',
          version: info.version ?? '0.0.0'
        },
        ...instructionsOf(info)
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: await surface.tools() });
    case 'tools/call': {
      if (typeof params.name !== 'string') {
        return error(id, INVALID_PARAMS, 'tools/call needs the name of a tool.');
      }
      const args = params.arguments;
      if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
        return error(id, INVALID_PARAMS, 'tools/call arguments must be an object.');
      }
      // A tool that fails (its thread threw, or its answer could not be sent back) is the agent's to hear about,
      // as a tool error it can read, not a request left unanswered.
      try {
        return ok(
          id,
          await surface.call(params.name, args as Record<string, unknown> | undefined, {
            ...(context ?? relayedContext(params)),
            data: asksForData(params)
          })
        );
      } catch (failure) {
        const said = failure instanceof Error ? failure.message : String(failure);
        return ok(id, {
          content: [{ type: 'text', text: `${params.name} failed: ${said}` }],
          isError: true
        });
      }
    }
    case 'resources/list':
      return ok(id, { resources: await surface.resources() });
    case 'resources/templates/list':
      return ok(id, { resourceTemplates: [] });
    case 'prompts/list':
      return ok(id, { prompts: listedPrompts(info.prompts) });
    case 'prompts/get': {
      const got = promptMessages(info.prompts, params.name, params.arguments);
      return 'error' in got ? error(id, INVALID_PARAMS, got.error) : ok(id, got.result);
    }
    case 'resources/read': {
      const uri = params.uri;
      const view = typeof uri === 'string' ? await surface.read(uri) : undefined;
      if (typeof uri !== 'string' || view === undefined) {
        return error(id, RESOURCE_NOT_FOUND, `No resource at ${String(uri)}.`);
      }
      return ok(id, {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(view) }]
      });
    }
    default:
      return error(id, METHOD_NOT_FOUND, `This server does not implement ${message.method}.`);
  }
}

/**
 * Who sent a request: the session `initialize` began, and the client it
 * said it was. Handed to `McpHandlerOptions.around` for each request.
 */
export interface McpCaller {
  /** The session's id, as sent in `Mcp-Session-Id`. */
  readonly session: string;
  /** The order sessions began in since the handler was made, from 1: a short way to tell two of one client apart. */
  readonly number: number;
  /** What the client said it was in `initialize`'s `clientInfo`; an empty name when it said nothing. */
  readonly client: { readonly name: string; readonly version: string };
  /** What this request may do, from `authorize` (or the one `token`); everything when neither is set. */
  readonly grant?: AgentGrant;
}

/** The most sessions remembered at once; the oldest is forgotten first, and its requests are then answered 404, to begin again. */
const MAX_SESSIONS = 256;

export interface McpHandlerOptions extends McpServerInfo {
  /**
   * Origins a browser may call from. A request carrying any other
   * `Origin` is refused, as the transport requires: without it, a web
   * page the person happens to have open could reach a server bound to
   * their own machine and send commands to their application. Agents
   * that are not browsers send no `Origin` and are unaffected.
   */
  allowedOrigins?: readonly string[];
  /**
   * Host names a request may be addressed to (its `Host` header, without
   * the port): any other is refused with 403. A server bound to the
   * person's own machine sets its loopback names, so a web page that a
   * rebinding DNS name points at 127.0.0.1 is turned away even before the
   * token is checked. Left out, any host is answered.
   */
  allowedHosts?: readonly string[];
  /**
   * A secret every request must carry as `Authorization: Bearer
   * <token>`. Worth setting whenever the port is reachable by anything
   * other than the person's own agents. It grants every scope; for
   * agents allowed some tools and not others, use `authorize`.
   */
  token?: string;
  /**
   * Decides what each request may do, from the request itself (its
   * `Authorization` header, as a rule): an `AgentGrant`, or null to
   * refuse it with a 401. A grant's scopes decide which tools and
   * resources the agent is listed and may call; see `AgentGrant`.
   * Checking a token (its signature, that its audience is this
   * resource, that it has not expired) is this function's job.
   *
   *   authorize: async request => {
   *     const claims = await verifyAccessToken(request.headers.get('authorization'));
   *     return claims === null ? null : { subject: claims.sub, scopes: claims.scope.split(' ') };
   *   }
   */
  authorize?: (request: Request) => AgentGrant | null | Promise<AgentGrant | null>;
  /**
   * Where agents get a token, for MCP's authorization flow. With it, a
   * refused request's 401 points at this server's protected resource
   * metadata (RFC 9728), which is answered at `PROTECTED_RESOURCE_PATH`.
   */
  oauth?: McpOAuthOptions;
  /**
   * Runs around every request, told who sent it: the session and the
   * client it belongs to, or null for a request outside any session. A
   * place to keep the caller in an `AsyncLocalStorage`, say, so the
   * commands a tool call runs can tell which agent asked:
   *
   *   around: (caller, handle) => agents.run(caller, handle)
   *
   * It must call `handle` and return what it returns.
   */
  around?: (caller: McpCaller | null, handle: () => Promise<JsonRpcResponse | null>) => Promise<JsonRpcResponse | null>;
}

/**
 * The Streamable HTTP transport, as a `fetch` handler.
 *
 *   Bun.serve({ hostname: '127.0.0.1', port: 7310, fetch: mcpHandler(surface, { name: 'notes' }) });
 *
 * It answers every path; mount it where the server routes `/mcp`.
 */
export function mcpHandler(
  surface: AgentSurfaceLike,
  options: McpHandlerOptions = {}
): (request: Request) => Promise<Response> {
  const sessions = new Map<string, McpCaller>();
  let begun = 0;
  const notices = surface.watch === undefined ? undefined : notifier(surface);
  const challenge =
    options.oauth === undefined
      ? 'Bearer'
      : `Bearer resource_metadata="${protectedResourceMetadataUrl(options.oauth.resource)}"`;
  return async request => {
    const origin = request.headers.get('origin');
    if (origin !== null && !(options.allowedOrigins ?? []).includes(origin)) {
      return text(403, `Requests from ${origin} are not allowed.`);
    }
    if (options.allowedHosts !== undefined) {
      const host = hostOf(request);
      if (!options.allowedHosts.includes(host)) return text(403, `Requests to ${host} are not allowed.`);
    }
    // Where to get a token is said to anyone: it is how an agent without one learns to ask.
    if (
      options.oauth !== undefined &&
      request.method === 'GET' &&
      new URL(request.url).pathname.startsWith(PROTECTED_RESOURCE_PATH)
    ) {
      return json(200, await protectedResourceMetadata(surface, options.oauth));
    }
    let grant: AgentGrant = FULL_GRANT;
    if (options.authorize !== undefined) {
      const given = await options.authorize(request);
      if (given === null) {
        return text(401, 'This server needs a valid access token.', {
          'www-authenticate': challenge
        });
      }
      grant = given;
    } else if (
      options.token !== undefined &&
      !sameText(request.headers.get('authorization') ?? '', `Bearer ${options.token}`)
    ) {
      return text(401, 'This server needs a bearer token.', {
        'www-authenticate': challenge
      });
    }
    const sessionId = request.headers.get('mcp-session-id');
    if (request.method === 'DELETE' && sessionId !== null) {
      sessions.delete(sessionId);
      notices?.end(sessionId);
      return new Response(null, { status: 204 });
    }
    // The stream for what the server says unasked: a resource a session subscribed to changed, or the tools did.
    if (request.method === 'GET' && notices !== undefined) {
      if (sessionId === null || !sessions.has(sessionId)) {
        return text(400, 'Open the event stream with the Mcp-Session-Id that initialize gave.');
      }
      return notices.stream(sessionId);
    }
    const version = request.headers.get('mcp-protocol-version');
    if (version !== null && !(MCP_PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
      return text(400, `Unsupported MCP protocol version ${version}.`);
    }
    if (request.method !== 'POST') {
      // GET is the optional stream for messages the server starts. A
      // surface that cannot watch has none, and 405 is how the transport
      // says so.
      return new Response(null, {
        status: 405,
        headers: { allow: 'POST, DELETE' }
      });
    }
    let message: unknown;
    try {
      message = await request.json();
    } catch {
      return json(400, error(null, PARSE_ERROR, 'The body is not JSON.'));
    }
    // `initialize` begins a session; anything else belongs to the one it names, if it is known.
    let started: McpCaller | null = null;
    if (isRequest(message) && message.method === 'initialize' && message.id !== undefined) {
      const info = (message.params?.clientInfo ?? {}) as {
        name?: unknown;
        version?: unknown;
      };
      started = {
        session: newSessionId(),
        number: ++begun,
        client: {
          name: typeof info.name === 'string' ? info.name : '',
          version: typeof info.version === 'string' ? info.version : ''
        }
      };
      sessions.set(started.session, started);
      if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
    }
    // A session the server does not know is answered 404, as the transport says, so the client begins a new one.
    if (started === null && sessionId !== null && !sessions.has(sessionId)) {
      return json(
        404,
        error(
          isRequest(message) ? (message.id ?? null) : null,
          INVALID_REQUEST,
          'This session has ended: send initialize to begin a new one.'
        )
      );
    }
    const session = started ?? (sessionId === null ? null : (sessions.get(sessionId) ?? null));
    const caller = session === null ? null : { ...session, grant };
    // A call of a tool the grant does not hold is refused as the transport says: 403, naming the scope to ask for.
    if (
      !grant.scopes.includes('*') &&
      isRequest(message) &&
      message.method === 'tools/call' &&
      typeof message.params?.name === 'string'
    ) {
      const tool = (await surface.tools()).find(each => each.name === message.params!.name);
      const scope = tool === undefined ? undefined : scopeOf(tool);
      if (!grantAllows(grant, scope)) {
        return json(
          403,
          error(
            message.id ?? null,
            INVALID_REQUEST,
            `Calling ${tool!.name} needs the scope ${scope}, which this token does not have.`
          ),
          {
            'www-authenticate': `Bearer error="insufficient_scope", scope="${scope}"${options.oauth === undefined ? '' : `, resource_metadata="${protectedResourceMetadataUrl(options.oauth.resource)}"`}`
          }
        );
      }
    }
    const context: AgentCallContext =
      caller === null
        ? {}
        : {
            ...(caller.client.name === '' ? {} : { agent: caller.client.name }),
            session: caller.session
          };
    const granted = grantedSurface(surface, grant);
    const handle = async (): Promise<JsonRpcResponse | null> => {
      if (
        notices !== undefined &&
        isRequest(message) &&
        message.id !== undefined &&
        (message.method === 'resources/subscribe' || message.method === 'resources/unsubscribe')
      ) {
        const uri = message.params?.uri;
        if (typeof uri !== 'string' || session === null) {
          return error(
            message.id,
            INVALID_PARAMS,
            `${message.method} needs a uri, sent in a session initialize began.`
          );
        }
        if (message.method === 'resources/unsubscribe') {
          notices.unsubscribe(session.session, uri);
          return ok(message.id, {});
        }
        if ((await granted.read(uri)) === undefined) {
          return error(message.id, RESOURCE_NOT_FOUND, `No resource at ${uri}.`);
        }
        notices.subscribe(session.session, uri);
        return ok(message.id, {});
      }
      const answered = await handleMcpMessage(granted, message, options, context);
      return notices === undefined ? answered : withNotices(message, answered);
    };
    const response = await (options.around === undefined ? handle() : options.around(caller, handle));
    if (response === null) return new Response(null, { status: 202 });
    const answered = json(200, response);
    if (started !== null) answered.headers.set('mcp-session-id', started.session);
    return answered;
  };
}

/** The host name a request is addressed to: its Host header without the port, else its URL's, lower case. */
function hostOf(request: Request): string {
  const header = request.headers.get('host');
  const host = header ?? new URL(request.url).host;
  // [::1]:7310 keeps its brackets; 127.0.0.1:7310 and localhost:7310 lose the port.
  return (host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.replace(/:\d+$/u, '')).toLowerCase();
}

/** What an agent is told on connecting: the application's own words, then how to operate it. */
function instructionsOf(info: McpServerInfo): { instructions?: string } {
  const parts = [info.instructions, info.operate === false ? undefined : OPERATE_INSTRUCTIONS].filter(
    (part): part is string => part !== undefined && part !== ''
  );
  return parts.length === 0 ? {} : { instructions: parts.join('\n\n') };
}

/** The caller a relay named in `_meta`, and its session, or an unknown one. */
/** Whether a call's `_meta` asks for its answer as data (`STRUCTURED_META`). */
function asksForData(params: Record<string, unknown>): boolean {
  const meta = params._meta;
  return typeof meta === 'object' && meta !== null && (meta as Record<string, unknown>)[STRUCTURED_META] === true;
}

function relayedContext(params: Record<string, unknown>): AgentCallContext {
  const meta = (typeof params._meta === 'object' && params._meta !== null ? params._meta : {}) as Record<
    string,
    unknown
  >;
  const agent = meta[AGENT_META];
  const session = meta[AGENT_SESSION_META];
  return {
    ...(typeof agent === 'string' && agent !== '' ? { agent } : {}),
    ...(typeof session === 'string' && session !== '' ? { session } : {})
  };
}

/** How long a change waits for others to the same resource before it is said, in milliseconds. */
const COALESCE_MS = 50;

/** How often a quiet event stream says it is still there, in milliseconds, before a proxy gives up on it. */
const KEEP_ALIVE_MS = 25_000;

/**
 * The server's side of what it says unasked: each session's event
 * streams and the resources it subscribed to, fed from the surface's
 * `watch`. A change to a resource reaches the sessions subscribed to it
 * as `notifications/resources/updated`, once per burst; a change to the
 * tools reaches every session as `notifications/tools/list_changed`.
 */
function notifier(surface: AgentSurfaceLike) {
  const streams = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>();
  const subscribed = new Map<string, Set<string>>();
  const waiting = new Set<string>();
  const encoder = new TextEncoder();
  let stopWatching: (() => void) | undefined;

  const send = (session: string, method: string, params?: Record<string, unknown>): void => {
    const event = encoder.encode(
      `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })}\n\n`
    );
    for (const controller of streams.get(session) ?? []) {
      try {
        controller.enqueue(event);
      } catch {
        // A stream the client closed between the change and now: its cancel removes it.
      }
    }
  };

  const heard = (change: AgentSurfaceChange): void => {
    if (change.type === 'tools') {
      for (const session of streams.keys()) send(session, 'notifications/tools/list_changed');
      return;
    }
    if (waiting.has(change.uri)) return;
    waiting.add(change.uri);
    setTimeout(() => {
      waiting.delete(change.uri);
      for (const [session, uris] of subscribed) {
        if (uris.has(change.uri)) send(session, 'notifications/resources/updated', { uri: change.uri });
      }
    }, COALESCE_MS);
  };

  const watchWhileOpen = (): void => {
    const open = [...streams.values()].some(set => set.size > 0);
    if (open && stopWatching === undefined) stopWatching = surface.watch!(heard);
    if (!open && stopWatching !== undefined) {
      stopWatching();
      stopWatching = undefined;
    }
  };

  return {
    stream(session: string): Response {
      let held: ReadableStreamDefaultController<Uint8Array> | undefined;
      let alive: ReturnType<typeof setInterval> | undefined;
      const body = new ReadableStream<Uint8Array>({
        start: controller => {
          held = controller;
          const set = streams.get(session) ?? new Set();
          set.add(controller);
          streams.set(session, set);
          controller.enqueue(encoder.encode(': gesso\n\n'));
          alive = setInterval(() => controller.enqueue(encoder.encode(': still here\n\n')), KEEP_ALIVE_MS);
          watchWhileOpen();
        },
        cancel: () => {
          clearInterval(alive);
          if (held !== undefined) streams.get(session)?.delete(held);
          watchWhileOpen();
        }
      });
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          'mcp-session-id': session
        }
      });
    },
    subscribe(session: string, uri: string): void {
      const uris = subscribed.get(session) ?? new Set();
      uris.add(uri);
      subscribed.set(session, uris);
    },
    unsubscribe(session: string, uri: string): void {
      subscribed.get(session)?.delete(uri);
    },
    end(session: string): void {
      for (const controller of streams.get(session) ?? []) {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
      streams.delete(session);
      subscribed.delete(session);
      watchWhileOpen();
    }
  };
}

/** An `initialize` answer that says this server sends what it says unasked: subscriptions, and lists that change. */
function withNotices(message: unknown, answered: JsonRpcResponse | null): JsonRpcResponse | null {
  if (answered === null || !('result' in answered) || !isRequest(message) || message.method !== 'initialize') {
    return answered;
  }
  const result = answered.result as {
    capabilities?: Record<string, Record<string, unknown>>;
  };
  const capabilities = result.capabilities ?? {};
  return {
    ...answered,
    result: {
      ...result,
      capabilities: {
        ...capabilities,
        tools: { ...capabilities.tools, listChanged: true },
        resources: {
          ...capabilities.resources,
          subscribe: true,
          listChanged: true
        }
      }
    }
  };
}

/** A session id no one can guess: 128 random bits, as hex. */
function newSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Whether two strings are the same, taking as long however early they
 * differ, so a token cannot be guessed a character at a time from how
 * quickly it is refused.
 */
function sameText(a: string, b: string): boolean {
  let differs = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) differs |= (a.charCodeAt(i % Math.max(a.length, 1)) || 0) ^ b.charCodeAt(i);
  return differs === 0;
}

function isRequest(message: unknown): message is JsonRpcRequest {
  const candidate = message as Partial<JsonRpcRequest> | null;
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    !Array.isArray(candidate) &&
    candidate.jsonrpc === '2.0' &&
    typeof candidate.method === 'string'
  );
}

function ok(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function error(id: JsonRpcId | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });
}

function text(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', ...headers }
  });
}
