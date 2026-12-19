---
description: 'How every Gesso app becomes an MCP server whose tools are the channel contracts you already wrote, and why a coding agent writes Gesso well.'
---

# Built for AI agents

AI agents meet an application from two sides. Some use it: they read what it holds and do things for a person. Others write it: a coding agent that adds a screen or fixes a bug. Gesso gives the first kind tools made from contracts you already write, and gives the second kind types, tests and docs it can check its work against.

## Every channel becomes a tool

A Gesso application declares what it holds and what it can be asked to do in its [channels](/structure/channels-and-the-barrier). A channel's view is plain data, and its commands have names and typed arguments. Those are the parts of an AI agent's tool, so Gesso turns one into the other.

Here is the stock channel of Juniper Ceramics, a pottery shop:

```ts
/** What is on the shop's shelves. */
export const Stock = defineChannel('stock', {
  view: { products: [] as readonly Product[] },
  commands: {} as {
    /**
     * Adds units to a product's shelf count after a kiln firing.
     * @param id The product's id, such as "prd-01".
     * @param units How many came out of the kiln.
     */
    restock(id: string, units: number): void;
    /** Takes a product off the shop for good. @destructive @confirm Remove {id} from the shop? */
    retire(id: string): void;
  }
});
```

From that contract, and nothing else, an agent gets three tools:

| Tool            | From                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------- |
| `stock_view`    | the view: everything the channel holds, as JSON                                             |
| `stock_restock` | `restock`, taking `{ id: string, units: number }`, described by its JSDoc                   |
| `stock_retire`  | `retire`, marked destructive, and put to the person as "Remove prd-07 from the shop?" first |

[The Vite plugin](/tooling/vite-plugin#channels-described) reads the contract with the TypeScript checker and writes a JSON Schema of it onto the channel, with every description taken from the JSDoc. The comments are the interface an agent reads, so write them for someone who has never seen the code.

A command from an agent reaches the same handler that a click does, and its effect arrives in the view that the screen draws. The agent sees what it did, and the person sees it happen. Arguments that do not fit the contract are refused before anything is sent, with a sentence the agent can correct itself from.

JSDoc tags set how far an agent may go: `@confirm` asks the person first, `@destructive` and `@idempotent` mark the tool for the client, and `@hidden` keeps a command, a view key or a whole channel away from agents. [Agents and MCP](/structure/agents-and-mcp) has each tag, queries, and how the person is asked.

## The screen, as a screen reader hears it

Not everything is in a channel: a dialog's buttons, a tab, a field that is half filled in. For those, an agent reads and operates the interface through the semantics tree that a screen reader reads:

```text
- textbox "Customer name" value="Amara Okonkwo" [e3]
- checkbox "Email the receipt" [checked] [e4]
- button "Save order" [e5] (focused)
```

`ui_snapshot` reads the screen as that outline, and `ui_press`, `ui_type`, `ui_focus` and `ui_key` act on a control by its ref or by its role and name. A press is the click a pointer makes, so an agent can do what a person can and no more: a disabled control refuses it, and an open dialog's focus trap holds it. Put `agentConfirm` on a control, such as a Delete button, and an agent's press is put to the person first.

This is the tree that [`gesso-testing`](/guide/testing) queries. A control a test can find by role and name is a control an agent can use, so accessibility, tests and agents are one piece of work.

## Where an agent connects

| Where             | How                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| While you develop | The dev server is an MCP server. `pnpm dev` prints its address and the line that adds it to your agent             |
| In the browser    | `createApp({ webmcp: true })` registers the same tools with [WebMCP](https://webmachinelearning.github.io/webmcp/) |
| On the desktop    | An app from `create-gesso-app --template electrobun` serves its channels from the main process                     |
| On a server       | `agentSurface` and `mcpHandler` from `gesso-framework/agent` serve the channels over MCP's HTTP transport          |

[Agents and MCP](/structure/agents-and-mcp) covers each one. In development the same endpoint also lists the project's components and theme tokens, and draws a module to a PNG, so a coding agent builds with what the project has and looks at the result.

## Easy for a coding agent to write

A model writing a Gesso app has mostly seen React, and Gesso is not React: components run once, there is no DOM, and colour comes from a theme. Gesso tells the model so, and catches it when it guesses wrong:

- **Every new project says so.** `create-gesso-app` writes an `AGENTS.md` with the framework's rules, and a `CLAUDE.md` that points Claude Code at it.
- **The docs are published for models.** [llms.txt](https://gesso-docs.vercel.app/llms.txt) indexes every page, each section is one file with its size listed, and any page is markdown with `.md` on the end of its address.
- **Mistakes are type errors.** Layout, sizes, alignment and theme tokens are typed props, so most wrong guesses fail the typechecker with a message.
- **Work can be checked without a browser.** `gesso-testing` mounts a component in node and queries it by role and name, and a failed query prints the tree.

## What is not done

- The dev server tells a subscribed agent only that the tools changed, not that a view changed, and few agents act on either yet.
- WebMCP has been checked against the spec, not inside a browser that ships it.
- A desktop app offers its channels, not its screen: the screen is in each window's render worker, out of the main process's reach.

## Next

[Agents and MCP](/structure/agents-and-mcp) is the full reference: every tag, queries, confirmation, and each way to connect.
