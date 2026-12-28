---
description: 'Hand an application to an AI agent: its channels become MCP tools and resources, commands a person must approve are asked about first, and the person sees what the agent changed.'
---

# Agents and MCP

A channel is already the shape an AI agent wants. Its view is what the application holds, as plain data, and its commands are what it can be asked to do, by name, with typed arguments. `gesso-framework/agent` turns the channels an application serves into tools and resources an agent can use, and serves them over the [Model Context Protocol](https://modelcontextprotocol.io) (MCP). An agent's command reaches the same handler a click does, and its effect arrives in the same view the screen draws.

<LiveExample id="agentinbox" height="460" />

Press the button: an assistant reads the inbox through `support_view` and calls `support_assign` for each class question. The rows change because the commands reached the inbox's own handler, and one toast says what the agent did. The assistant is a short script making the calls a connected agent would. The surface comes from the registration the screen's channel uses:

<<< @/src/examples/AgentInboxExampleWorker.ts#surface

## Serving the surface

Outside development, give the surface to `mcpHandler` and serve it from the process that holds the channel sources:

```ts
import { agentSurface, mcpHandler } from 'gesso-framework/agent';

const surface = agentSurface([support, products]);

Bun.serve({
  hostname: '127.0.0.1',
  port: 7310,
  fetch: mcpHandler(surface, { name: 'juniper', instructions: 'The Juniper Ceramics shop admin.' })
});
```

```bash
claude mcp add --transport http juniper http://127.0.0.1:7310/mcp
```

`support` and `products` are the `{ token, source }` registrations you hand to `serveChannels` or `createDesktopApp`. On connecting, the agent is told your `instructions`, then how to operate a Gesso app (`OPERATE_INSTRUCTIONS`); `operate: false` leaves that out. This one answers any program that reaches the port, so give it a `token` before anyone else runs it: [Serving agents](/structure/agents-serving) covers the guards a server needs.

## What the agent sees

For each channel:

| What                    | Name                     | Does                                                            |
| ----------------------- | ------------------------ | --------------------------------------------------------------- |
| A resource              | `gesso://<channel>/view` | Holds the view as JSON                                          |
| A read-only tool        | `<channel>_view`         | Returns the view, for the agents that call tools, not resources |
| A tool for each command | `<channel>_<command>`    | Sends the command and returns the view once it has settled      |
| A tool for each query   | `<channel>_<query>`      | Returns what the query answers, and moves nothing on the screen |

`<channel>_view`'s output schema gives each view key's type and the first sentence of its JSDoc, and what is inside a key its types alone: the tool list is read before every session's first call, so the whole prose would cost every agent every time. `viewFieldsText(token)` from `gesso-framework/agent` gives each key with its whole description, for the application to serve where its agents read guides.

Over MCP, a tool that lists no output schema is answered in words alone, because a client may hand its model the data as well and pay for the answer twice. Your own tool can list one (`AgentToolDefinition.outputSchema`), and its data is sent. A program that reads a tool's data without one asks for it in the call: `_meta: { 'gesso/structured': true }` (`STRUCTURED_META` from `gesso-framework/agent`).

A command returns the view after it, so an agent sees what its call did. The call waits for the view to change and stay quiet for `quietMs` (50), or at most `settleMs` (1000). A command that changes nothing says the view is the same as before, which is how an agent learns an id matched nothing. A command that throws, or returns a promise that rejects in that time, is a failed call with its message.

### Queries: reading without moving the screen

A view usually holds only what is on screen, so an agent with only commands would have to change the person's filter to find anything else. A query answers the agent alone. Declare it beside the commands and answer it where the data is:

```ts
export const Orders = defineChannel('orders', {
  view: { rows: [] as readonly OrderRow[] },
  commands: {} as { markPacked(id: string): void },
  queries: {} as {
    /**
     * Orders that match a filter, without changing the person's list.
     * @param limit At most this many; 50 if left out.
     */
    find(filter: OrderFilter, limit?: number): readonly OrderRow[];
  }
});

serve(Orders, {
  view: { rows: list.rows },
  commands: { markPacked: id => store.markPacked(id) },
  queries: { find: (filter, limit = 50) => store.find(filter, limit) }
});
```

A query returns plain data or a promise of it, is read-only for the agent, and fails the call if it throws or takes over 30 seconds. Components do not call queries.

### From the contract

What an agent reads about a tool comes from the contract's types and JSDoc, which [the Vite plugin](/tooling/vite-plugin#channels-described) turns into schemas:

- The JSDoc on the token and each command is the tool's description, and each parameter is a named input. Arguments that do not fit are refused with a sentence naming the field.
- `@destructive` and `@idempotent` become the hints a client shows beside the tool.
- `@hidden` keeps a command or a query from agents, and keeps a view key out of everything an agent reads.
- `@confirm` asks the person first.

A channel nobody described is still offered, with its commands taking a positional `arguments` list. Whether one of them is marked `@confirm` is not known, so the person is asked before each. Describe the channel, or call `describeChannel` by hand, and only the commands you marked ask.

## Asking the person

A command marked `@confirm` is not sent until the person says yes. Write the question after the tag, with `{parameter}` where an argument goes:

```ts
/** Refunds an order in full. @confirm Refund {id}? */
refund(id: string): void;
```

When the question needs data, word it in the source's `confirm`, which takes the command's arguments and returns a string or `{ title, detail?, action? }`:

```ts
serve(Orders, {
  view: { rows },
  commands: { refund: id => store.refund(id) },
  confirm: {
    refund: id => {
      const order = store.get(id);
      return {
        title: `Refund ${order.id}?`,
        detail: `${formatMoney(order.totalCents)} to ${order.customer}`,
        action: 'Refund'
      };
    }
  }
});
```

A bare `@confirm` asks "Allow refund in orders?" with the arguments as the detail.

`renderRoot(App).useAgentConfirm(agentConfirmDialog())` asks in a [Dialog](/components/dialog) on the canvas, naming the agent. A new project has it already; without it the page uses the browser's dialog.

The answer is `approved`, `declined` or `unavailable`. `unavailable` is not a no: the command is not sent, and the agent is told why nobody could be asked (the window is hidden, or no answer came in `AGENT_CONFIRM_MS`, 110 seconds), so it can ask the person to bring the window forward. On a server, pass `confirm` to `agentSurface`; without one, a `@confirm` command is refused.

Only the person answers. While a question is open, the [screen tools](/structure/agents-on-the-screen) that act are refused for every agent connected, wherever the question is shown, and the ones that read still answer. The person's own pointer, keyboard and screen reader work as they always do.

### The screen tools act as the person

An agent can also press what the person sees ([agents on the screen](/structure/agents-on-the-screen)), including a Delete button that sends a command the contract never marked. Mark the control with `agentConfirm`, and an agent's press, typing or key on it, or on anything inside it, is put to the person through the same `confirm`:

```tsx
<box agentConfirm="Refund this order?">
  <Button label="Refund" tone="danger" onClick={() => orders.send.refund(id)} />
</box>
```

A string is the question; `true` asks one written from the control's name; `agentConfirm={false}` lets a control inside a marked one through. Focus, Tab and Escape never ask, nor do the arrow keys, except on a control whose value they change, such as a slider. A person's own clicks are untouched.

## What agents did

Every runtime records each agent call that can change something in `AgentActivityService`, with the agent's name and the outcome (`changed`, `unchanged`, `declined`, `unasked` or `failed`). Put `AgentActivityToast` anywhere in the app, as the example does, and once an agent has been quiet it says the burst in one sentence. The service's `entries` keeps the last 500, and `describeAgentActivity` words a run of them. A server records with `recordAgentActivity(surface, activity)`.

## In development, with nothing to write

A browser tab cannot listen on a port, so a web app cannot host the server itself. In development it does not need to: [the Vite plugin](/tooling/vite-plugin) serves MCP at `/__gesso/mcp` on the dev server and prints how to connect, under the root folder's name unless `agentName` gives another:

```text
  ➜  Agents:  http://localhost:5173/__gesso/mcp  (MCP, as my-app)
             claude mcp add --transport http my-app http://localhost:5173/__gesso/mcp
```

Open the app in a browser and connect. The agent sees every channel the open page can reach, and its commands change the page in front of you: each message goes down the hot-reload socket to the page, which answers it against its workers. With several tabs open the newest on your machine answers, and `windows_list` and `windows_use` let an agent pick one, a phone's included. The endpoint refuses requests from browser pages, and a build carries none of it.

The endpoint answers agents on the machine the dev server runs on, also when the server listens on the network (`vite --host`) for a phone to open the page. To let an agent on another machine in, give [the plugin](/tooling/vite-plugin#an-endpoint-for-agents) an `agentToken`.

## More of the surface

### Operating the interface

Channels are the app's own vocabulary. For what they do not cover, such as a dialog's buttons or a half-filled field, an agent reads and works the screen as a screen reader would: [agents on the screen](/structure/agents-on-the-screen).

### Designing with what the project has

The dev server also offers the project's components, its theme tokens and a renderer that draws a module to a PNG, so an agent builds screens from what the project already has: [agents designing with your components](/structure/agents-designing).

### On the desktop

A desktop app serves its channels to agents from the main process, and relays the screen tools from its windows: [agents in a desktop app](/structure/agents-on-the-desktop).

### The server

`mcpHandler`'s guards, scopes and OAuth, prompts, telling agents apart, and WebMCP in the browser: [serving agents](/structure/agents-serving).

## Limits

- **The surface runs where the data does.** It needs the channel sources, so it lives in the process or worker that serves them. A web app in production cannot host the server in the tab; in development the dev server does it for the page.
- **Descriptions come from the Vite plugin or `gesso-channels`.** A bundle neither has seen offers its channels undescribed, and asks the person before every command.

## Next

[Agents on the screen](/structure/agents-on-the-screen): what an agent can do when a channel does not cover the task.
