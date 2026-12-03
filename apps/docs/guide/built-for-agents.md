---
description: 'How Gesso is built for AI agents: every app is an MCP server whose tools are the channel contracts you already wrote, and every app is easy for a coding agent to write.'
---

# Built for AI agents

AI agents meet an application from two sides. Some use it: they read
what it holds and ask it to do things, on a person's behalf. Others
write it: a coding agent adding a screen or fixing a bug. Gesso is
built for both, and for the first it asks nothing of you that you were
not already writing.

## Every app is an MCP server

A Gesso application already declares, in one place, what it holds and
what it can be asked to do: its [channels](/structure/channels-and-the-barrier).
A channel's view is plain data. Its commands have names and typed
arguments. That is exactly what an AI agent's tools are, so Gesso turns
one into the other.

```ts
/** The notes the person has written. */
export const Notes = defineChannel('notes', {
  view: { rows: [] as readonly NoteRow[] },
  commands: {} as {
    /** Opens a note in the editor. @param id The note's id. */
    open(id: string): void;
    /** Deletes a note for good. @destructive @confirm */
    remove(id: string): void;
  }
});
```

From that contract, with nothing else written, an agent gets:

| Tool           | From                                                                        |
| -------------- | --------------------------------------------------------------------------- |
| `notes_view`   | the view: everything the channel holds, as JSON                             |
| `notes_open`   | `open`, taking `{ id: string }`, described as "Opens a note in the editor." |
| `notes_remove` | `remove`, marked destructive, and put to the person before it is sent       |

[The Vite plugin](/tooling/vite-plugin#channels-described) reads the
contract with TypeScript's checker and writes a JSON Schema of it onto
the token, taking every description from the JSDoc. So the comments are
the interface an agent reads: write them for someone who has never
seen the code.

A command an agent sends reaches the same handler a click does, and its
effect arrives in the same view the screen draws, so the agent sees what
it did and the person sees it happen. Arguments that do not fit the
contract are refused before anything is sent, with a sentence the agent
can correct itself from.

Four tags decide how far an agent may go:

| Tag            | What happens                                                          |
| -------------- | --------------------------------------------------------------------- |
| `@confirm`     | The person is asked first, and the command is sent only if they agree |
| `@destructive` | The tool is marked as one that cannot be undone, which clients show   |
| `@idempotent`  | The tool is marked safe to repeat                                     |
| `@hidden`      | The command is not offered to agents at all                           |

A channel can also declare queries: functions that return data, such
as `find(filter): IssueRow[]`. An agent asks them as read-only tools,
so it can look through all of the person's issues without changing the
list that the person is looking at.
[Queries](/structure/agents-and-mcp#queries-reading-without-moving-the-screen)
has the detail.

A `@confirm` command is put to the person in their own words, not as
a command and its arguments: write the question after the tag
(`@confirm Delete the note {id}?`), or word it from the data in
`serve`. With `useAgentConfirm(agentConfirmDialog())`, which a new
project has already, it is asked in a dialog on the app's own screen,
and it says which agent is asking. When nobody can be asked, because
the window is hidden for example, the agent is told that, not that the
person said no.
[Asking the person](/structure/agents-and-mcp#asking-the-person) has
the detail.

`@hidden` on a view key keeps that key out of everything an agent
reads: geometry for the screen, a clipboard, the text of a file being
saved. An agent is handed the rest of the view after every command, so
bulk only a screen can use is better kept from it.

`@hidden` on the token itself keeps the whole channel from agents: no
view tool, no commands, no resource. It is for a channel that is the
application's own plumbing, such as the barrier between its threads,
when a channel written for agents sits beside it.

The person sees what an agent did. Each command it sends and each
control it presses is written down with the agent's name, and
`AgentActivityToast`, which a new project has already, says each burst
in a toast: "Claude Code made 9 changes: update ×8, create."

## And the screen, as a screen reader hears it

Not everything is in a channel: a dialog's buttons, a tab, a field the
person is halfway through. For those, an agent can read and operate the
interface itself, through the same semantics tree a screen reader reads.

```text
- textbox "Your name" value="Ada Lovelace" [e3]
- checkbox "Send me the weekly email" [checked] [e4]
- button "Save" [e5] (focused)
```

`ui_snapshot` reads the screen as that outline, or one part of it, and
`ui_press`, `ui_type`, `ui_focus` and `ui_key` act on a control by its
ref or by its role and name, each answering with what changed since the
agent last read the screen rather than the whole window. A press is the click a pointer makes and typing is the
edit a keyboard makes, so an agent can do what a person could and no
more: a disabled control refuses it, and an open dialog's focus trap
holds it. An agent checking code it just wrote is told when that code
threw, with the error and where, rather than finding the screen missing.
[Operating the interface](/structure/agents-and-mcp#operating-the-interface)
has the detail.

These tools act as the person, so an agent could press the Delete in a
confirmation the screen draws. Mark such a control `agentConfirm="Delete
this expense?"`, and an agent's press is put to the person first, as a
`@confirm` command is.

This is the same tree `gesso-testing` queries, so a control a test can
find by role and name is a control an agent can use. Accessibility, the
test suite and agents are one investment rather than three.

## And what the project already has

An agent building a screen should use the project's own components and
its theme's names, not redraw them. In development the same endpoint
lists the components, read from the source: `library_overview`,
`library_search` and `library_get` give each one's purpose, its inputs
and where it is used, and `tokens_view` gives the theme's colours, type,
radii and spacing by name. `render_frame` draws a module of the project
to a PNG at any width, in the application's own pixels, so an agent
looks at what it built before calling it done.
[Designing with what the project has](/structure/agents-and-mcp#designing-with-what-the-project-has)
has the detail.

## Where an agent connects

**While you develop**, the dev server is an MCP server. `pnpm dev`
prints its address, which any MCP client connects to, and the line to
add it in Claude Code, Codex and Gemini CLI:

```text
  ➜  Agents:  http://localhost:5173/__gesso/mcp  (MCP, as my-app)
             claude mcp add --transport http my-app http://localhost:5173/__gesso/mcp
             codex mcp add my-app --url http://localhost:5173/__gesso/mcp
             gemini mcp add --transport http my-app http://localhost:5173/__gesso/mcp
```

Open the app in a browser and the agent can read every channel the page
reaches, send their commands, and operate the screen, all in the page in
front of you.

**In the browser**, `createApp({ webmcp: true })` registers the same tools
with [WebMCP](https://webmachinelearning.github.io/webmcp/), for an agent
the browser runs. WebMCP is an origin trial in Chrome 149 to 156; where a
browser does not have it, nothing is registered and nothing breaks.

**On the desktop**, an app from `create-gesso-app --template electrobun`
serves its channels to agents from the main process as soon as it
starts, prints the line to connect, and asks the person with a native
dialog before a `@confirm` command.

**On a server**, `agentSurface` and `mcpHandler` from
`gesso-framework/agent` serve the channels over MCP's HTTP transport from
any process that holds them and can listen on a port: a Bun or Node
server, or a desktop app's main process.

[Agents and MCP](/structure/agents-and-mcp) covers all three.

## Easy for a coding agent to write

A model writing a Gesso app has mostly seen React, and Gesso is not
React: components run once, there is no DOM, and colour comes from a
theme. Gesso meets that head on.

- **Every new project says so.** `create-gesso-app` writes an
  `AGENTS.md`, the framework's rules in one page, and a `CLAUDE.md` that
  points Claude Code at it.
- **The documentation is published for models.**
  [llms.txt](https://gesso-docs.vercel.app/llms.txt) indexes every page,
  each section is one file a model can hold, such as
  [llms-guide.txt](https://gesso-docs.vercel.app/llms-guide.txt), with its
  size listed, and any page is markdown with `.md` on the end of its
  address.
- **Mistakes are type errors.** Layout, sizes, alignment and theme tokens
  are typed props, so most wrong guesses fail the typechecker with a
  message, which is the feedback an agent acts on fastest.
- **Work can be checked without a browser.**
  [`gesso-testing`](/guide/testing) mounts a component in node and
  queries it by role and name; a failed query prints the tree, so the
  agent sees what is there.
- **And with one.** A browser automation tool reads the app through the
  accessibility mirror, and the dev server's agent endpoint lets a coding
  agent drive the running app to see that its change works.

## What is not done

- **The dev server pushes only tool changes.** `mcpHandler` tells a
  subscribed agent when a view changes, but the dev server's endpoint
  says only that the tools changed. Few agents act on either yet.
- **WebMCP has been checked against the spec, not inside a browser that
  ships it.** The browser used here had no trial token.
- **A desktop app offers its channels, not its screen.** The main
  process serves the agent, and the screen is in each window's render
  worker, out of its reach.

## Next

[Agents and MCP](/structure/agents-and-mcp) is the reference for
everything on this page.
