import { handleMcpMessage, type JsonRpcResponse, type McpServerInfo } from './mcp';
import { AGENT_PORT, combineSurfaces, remoteSurface } from './remote';
import { confirmInWindow } from './webmcp';
import type { AgentSurfaceLike } from './AgentSurface';

/**
 * The page's half of the development agent bridge.
 *
 * `gesso-vite-plugin` serves MCP at `/__gesso/mcp` on the dev server,
 * but the channels are in the page's workers, and a server cannot
 * reach a worker. The page can, and it already holds a socket to the
 * server: Vite's HMR connection. So the server relays each JSON-RPC
 * message down that socket, this answers it against the render
 * worker's agent port, and the answer goes back up the same way.
 *
 * MCP is spoken here, in the page, rather than on the server, so the
 * server needs nothing from the framework and the workers need nothing
 * from MCP. The plugin injects the call in a dev server only; a build
 * carries no reference to this module.
 */

/** The part of `import.meta.hot` this uses. */
export interface DevAgentHot {
  send(event: string, data?: unknown): void;
  on(event: string, listener: (data: never) => void): void;
}

/** What the bridge needs of an application: a way to reach its render worker. */
export interface DevAgentApp {
  openRenderPort(key: string): MessagePort | undefined;
}

/** Server to page. */
export interface DevAgentRequest {
  readonly id: number;
  readonly message: unknown;
}

/** Page to server. */
export interface DevAgentResponse {
  readonly id: number;
  readonly response: JsonRpcResponse | null;
}

/** The HMR events the bridge speaks. The plugin's half uses the same names. */
export const DEV_AGENT_EVENTS = {
  ready: 'gesso:agent:ready',
  request: 'gesso:agent:request',
  /** Page to server: a request has arrived and is being answered, so the page is running. */
  received: 'gesso:agent:received',
  response: 'gesso:agent:response'
} as const;

export function connectDevAgent(app: DevAgentApp, hot: DevAgentHot, info: McpServerInfo = {}): void {
  let surface: AgentSurfaceLike | undefined;
  /**
   * The app's surface, once it is mounted: its render worker does not
   * exist before. Opened once, and kept.
   */
  const reach = (): AgentSurfaceLike | undefined => {
    if (surface === undefined) {
      const port = app.openRenderPort(AGENT_PORT);
      // A command marked `@confirm` is put to the person here, in the
      // page they are looking at. A browser's own dialog: in development
      // that is enough, and it cannot be mistaken for the application's.
      surface = port === undefined ? undefined : remoteSurface(port, { confirm: confirmInWindow });
    }
    return surface;
  };
  hot.on(DEV_AGENT_EVENTS.request, (request: DevAgentRequest) => {
    // Said at once, before the answer: a page paused in a hidden window
    // says nothing, and the server tells the agent so in moments.
    hot.send(DEV_AGENT_EVENTS.received, { id: request.id });
    void handleMcpMessage(reach() ?? combineSurfaces([]), request.message, {
      name: info.name ?? (document.title || 'gesso'),
      ...info
    }).then(response => hot.send(DEV_AGENT_EVENTS.response, { id: request.id, response } satisfies DevAgentResponse));
  });
  /**
   * Whether the app answers with its tools yet. Not before it is mounted,
   * and not at once after: a render worker lists none until the app in it
   * has set its surface up, which a large app takes a while to load. An
   * agent asked then kept an empty list, and the server remembered it for
   * the next restart, so an agent started while the page loaded saw none
   * of the app's tools. Until it has, the page is not said to be open: the
   * server lists the tools the page last listed, and a call waits for it.
   */
  let ready = false;
  const announce = () => {
    if (!ready) {
      return;
    }
    try {
      hot.send(DEV_AGENT_EVENTS.ready, { title: document.title, url: location.href });
    } catch {
      // Not connected yet (a page reloaded as its dev server came back
      // connects after it loads): said when it connects, below. Thrown,
      // it also left the page never listening for that, so it was never
      // said, and an agent was told no page is open for good.
    }
  };
  // A restarted dev server is a new one that has never heard of this
  // page, and the page reconnects to it without reloading. Saying so
  // again on every connection is what keeps an agent from being told
  // no page is open while one plainly is.
  hot.on('vite:ws:connect', announce);
  const untilReady = () => {
    const reached = reach();
    const again = () => setTimeout(untilReady, READY_LOOK_MS);
    if (reached === undefined) {
      again();
      return;
    }
    void Promise.resolve(reached.tools()).then(tools => {
      if (tools.length === 0) {
        again();
        return;
      }
      ready = true;
      announce();
    }, again);
  };
  untilReady();
}

/** How often a page whose app lists no tools yet looks again: what an agent waits on, so soon after. */
const READY_LOOK_MS = 100;
