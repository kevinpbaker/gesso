---
description: "Serve a Gesso app's agent surface outside the dev server: mcpHandler with its origin, host and token guards, scopes and OAuth, prompts, telling agents apart, change notifications, and WebMCP in the browser."
---

# Serving agents

In development the dev server serves your channels to agents with nothing to write ([agents and MCP](/structure/agents-and-mcp#in-development-with-nothing-to-write)). Outside it, you serve the [agent surface](/structure/agents-and-mcp) yourself, from a server process with `mcpHandler`, or from the page itself with WebMCP. This page covers what each needs; the [desktop](/structure/agents-on-the-desktop) has its own wrapper.

## `mcpHandler`

`mcpHandler(surface, options)` is MCP's Streamable HTTP transport as a `fetch` handler, `(Request) => Promise<Response>`, which `Bun.serve`, Deno and a service worker take directly. The framework imports no server. It answers with JSON rather than an event stream, which the transport allows.

```ts
Bun.serve({
  hostname: '127.0.0.1',
  port: 7310,
  fetch: mcpHandler(surface, {
    name: 'juniper',
    allowedHosts: ['127.0.0.1', 'localhost'],
    token: process.env.AGENT_TOKEN
  })
});
```

Three options guard it:

- **`allowedOrigins`.** A request that carries an `Origin` header is refused unless that origin is in this list, and the list is empty by default. So a web page the person has open cannot reach a server on their machine and send commands to their app. Agents are not browsers and send no `Origin`. Set this only to let a browser page of your own call the server.
- **`allowedHosts`.** A request addressed to any other host name (its `Host` header, without the port) is refused with 403. Set it to the loopback names, so a web page that a rebinding DNS name points at `127.0.0.1` is turned away before the token is checked. Left out, any host is answered.
- **`token`.** Every request must carry it as `Authorization: Bearer <token>`. Set it whenever anything but the person's own agents can reach the port. It is compared in constant time.

Bind to `127.0.0.1`, not every interface, unless you mean to.

## Scopes and OAuth

One token lets an agent do everything. To let agents do some things and not others, pass `authorize`, which takes each request and returns what it may do, or null to refuse it:

```ts
mcpHandler(surface, {
  name: 'juniper',
  authorize: async request => {
    const claims = await verifyAccessToken(request.headers.get('authorization'));
    return claims === null ? null : { subject: claims.sub, scopes: claims.scope.split(' ') };
  },
  oauth: {
    resource: 'https://admin.juniper.example.com/mcp',
    authorizationServers: ['https://auth.juniper.example.com']
  }
});
```

Every tool says the scope it needs, under `_meta['gesso/scope']`:

| Tool                                       | Scope                     |
| ------------------------------------------ | ------------------------- |
| `<channel>_view`, a query, a view resource | `<channel>:read`          |
| A command                                  | `<channel>:write`         |
| `ui_*`                                     | `screen`                  |
| `tokens_view`, `render_frame`              | `design`                  |
| An app's own tool                          | `app:read` or `app:write` |

`<channel>:write` includes `<channel>:read`, and `*` is everything. `@scope admin` on a command or query gives it a scope of its own; `@scope orders` on the token names its scopes `orders:read` and `orders:write`. An agent is listed only the tools its grant holds. Any other call is refused with HTTP 403 and a `WWW-Authenticate` header naming the scope, which is how MCP tells a client to ask for more.

With `oauth`, Gesso is the resource server in MCP's authorization flow. A refused request's 401 points at the protected resource metadata (RFC 9728), which `mcpHandler` answers under `/.well-known/oauth-protected-resource`; `protectedResourceMetadata(surface, oauth)` gives it to a server that routes that path elsewhere. Checking the token's signature, audience and expiry is `authorize`'s job. Gesso is not an authorization server and does not register clients.

## Prompts

`prompts` offers the person ready-made messages to their agent, which most agents show as slash commands. Each is text you write once, with `{{name}}` for each argument the person fills in:

```ts
mcpHandler(surface, {
  name: 'juniper',
  prompts: [
    {
      name: 'restock',
      description: 'Plan a restock for one category',
      arguments: [{ name: 'category', required: true }],
      text: 'Read stock_view, find the {{category}} at or below their reorder point, and draft a kiln plan.'
    }
  ]
});
```

`serveDesktopAgent` takes the same option, and the Vite plugin's `agentPrompts` offers them from the dev server.

## Which agent is asking

A command is called with its arguments and nothing else, so it cannot tell one agent from another. The server can: `initialize` begins a session, answered with an `Mcp-Session-Id` the client sends on every later request, and the session remembers the client's `clientInfo`. `around` runs around each request with that caller (null outside a session), so you can keep it where your commands find it:

```ts
import { AsyncLocalStorage } from 'node:async_hooks';
import type { McpCaller } from 'gesso-framework/agent';

const asking = new AsyncLocalStorage<McpCaller | null>();
mcpHandler(surface, { token, around: (caller, handle) => asking.run(caller, handle) });

// in a command, as it runs:
const who = asking.getStore(); // { session: '9f…', number: 2, client: { name: 'claude-code', version: '2.1.0' } }
```

`number` counts sessions from 1. `DELETE` with the session's id ends it. A request naming a session the server does not know is answered 404, as the transport requires, and the client starts again. `around` is also told the grant, as `caller.grant`.

## Change notifications

A session that opens the GET event stream and sends `resources/subscribe` for a channel's view hears `notifications/resources/updated` when that view changes, once per burst. Every open stream hears `notifications/tools/list_changed` when the tools change. A surface that cannot `watch` declines the stream with 405. The dev server's endpoint says when the tools change, but not when a view does.

`handleMcpMessage(surface, message)` is the same server without the transport: one JSON-RPC message in, one answer out. Wrap it for stdio, or to relay messages from somewhere else.

## WebMCP, in the browser

[WebMCP](https://webmachinelearning.github.io/webmcp/) goes the other way: the page registers tools with the browser, and an agent the browser runs calls them. There is no server or port, and the tools last as long as the page:

```ts
createApp({ webmcp: true }).mount('#app');
```

Once the app mounts, each tool the surface offers, the screen tools included, is registered with `document.modelContext.registerTool`, and removed when the app is disposed. View tools carry `readOnlyHint` and a `@destructive` command carries `consequentialHint`. WebMCP has no way to ask the person, so a `@confirm` command is asked in the app's own dialog when it has one (`useAgentConfirm`), else with `window.confirm`; pass `webmcp: { confirm }` to ask another way. The code loads only for an app that asks for it, and the dev server turns it on unless the app says otherwise.

An app made with `createSyncApp` has no render worker, so the page answers agents itself, and asks for WebMCP on its builder:

```ts
createSyncApp(App).useChannel(Stock, { source }).useWebMcp().mountSync('#app');
```

## Limits

- **WebMCP is new.** Chrome offers it as an origin trial from Chrome 149 to 156. A browser without it has no `document.modelContext`, so nothing is registered and nothing fails; before Chrome 150 the API was `navigator.modelContext`, which is read when the new name is missing.
- **A browser tab cannot host `mcpHandler`.** A web app in production serves agents through WebMCP or from a server that holds its channel sources.

## Next

[Semantics](/access/semantics): the roles, names and states that the screen tools read, and a screen reader too.
