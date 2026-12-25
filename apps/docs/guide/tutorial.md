---
description: 'Build a whole Gesso app step by step: three screens, a form, data that is kept in its own worker and survives a reload, a test, and a build to ship.'
---

# Build a whole app

A pottery studio tries a glaze, fires it and writes down how it came out.
This tutorial builds the app for those notes: a list to search, a page
for each glaze, a form for a new one, and data that is still there
tomorrow. This is the finished app:

<LiveExample id="tutorial" height="480" />

You write nine short files, and most steps end with something to try. It
helps to have read [Your first component](/guide/counter), and nothing
else is assumed.

## 1. Create the project

You need Node 24 or later. Older versions bring an npm that cannot
install the test runner in step 7.

```bash
npm create gesso-app@latest glaze-notes
cd glaze-notes
npm install
npm run dev
```

Open the address that Vite prints, and press **Add one**. That is a
Gesso app: `src/main.ts` puts a canvas on the page, and `src/worker.ts`
draws `src/App.tsx` into it from a worker. Leave the server running. You
replace the counter in step 3 and never touch `main.ts`.

## 2. Keep the data in its own worker

Start with what the app knows. Make a file for the contract, called a
[channel](/guide/state-and-services): what a screen can read, and what it
can ask for.

```ts
// src/glazes.ts
import { defineChannel } from 'gesso-framework';

export const RESULTS = ['Untested', 'Keep', 'Drop'] as const;
export type Result = (typeof RESULTS)[number];

/** One glaze the studio has tried, or means to. */
export interface Glaze {
  readonly id: string;
  readonly name: string;
  /** The kiln's top temperature, in °C. */
  readonly temperature: number;
  readonly result: Result;
  readonly note: string;
}

/** The studio's glaze notes. */
export const Glazes = defineChannel('glazes', {
  view: {
    /** Every glaze, newest first. */
    list: [] as readonly Glaze[],
    /** True until the saved notes have been read. */
    opening: true,
    /** Why the notes are not being saved, or null while they are. */
    problem: null as string | null
  },
  commands: {} as {
    /** Adds a glaze to the top of the list. */
    add(glaze: Glaze): void;
    /** Changes what is written about a glaze. @param id The glaze's id. */
    change(id: string, changes: Partial<Pick<Glaze, 'temperature' | 'result' | 'note'>>): void;
    /** Deletes a glaze for good. @param id The glaze's id. @destructive @confirm */
    remove(id: string): void;
  }
});
```

Then the code behind it. `persisted` is a value that is read from a store
when the app starts, and written back after each change:

```ts
// src/glazeBook.ts
import { computed, internalState, persisted, serve, type StorageAdapter } from 'gesso-framework/worker';

import { Glazes, type Glaze } from './glazes';

/** What the list shows the first time the app is opened. */
const SAMPLES: readonly Glaze[] = [
  { id: 'celadon', name: 'Celadon', temperature: 1260, result: 'Keep', note: 'Pools well in carved lines.' },
  { id: 'rutile-blue', name: 'Rutile blue', temperature: 1220, result: 'Untested', note: '' },
  { id: 'iron-red', name: 'Iron red', temperature: 1240, result: 'Drop', note: 'Too thick. It ran onto the shelf.' }
];

/** The glaze notes: what the screens read, and what each command does. */
export function glazeBook(storage: StorageAdapter) {
  const book = persisted(storage, 'glazes', { initial: SAMPLES });
  const opening = internalState(true);
  void book.hydrated.then(() => (opening.value = false));

  const edit = async (change: (list: readonly Glaze[]) => readonly Glaze[]) => {
    await book.hydrated;
    book.set(change(book.current));
  };

  return serve(Glazes, {
    view: {
      list: computed(() => (opening.value ? [] : book.value.value)),
      opening,
      problem: computed(() => book.error.value ?? book.saveError.value)
    },
    commands: {
      add: glaze => edit(list => [glaze, ...list]),
      change: (id, changes) => edit(list => list.map(glaze => (glaze.id === id ? { ...glaze, ...changes } : glaze))),
      remove: id => edit(list => list.filter(glaze => glaze.id !== id))
    }
  });
}
```

Two rules keep the data right:

- **Nothing uses the list before the saved one has been read.** Reading
  takes a moment, and until it ends `persisted` holds the samples. So the
  screens get an empty list and `opening`, and a command waits its turn.
- **A command makes a new list** and does not change the old one in
  place. A new array is what tells the screens that something changed.

Last, the worker that runs it. The name of this file matters:
`gesso-vite-plugin` looks for `AppWorker.ts` beside `main.ts` and starts
it.

```ts
// src/AppWorker.ts
import { OpfsStorage, serveChannels } from 'gesso-framework/worker';

import { glazeBook } from './glazeBook';

serveChannels([glazeBook(new OpfsStorage({ directory: 'glaze-notes' }))]);
```

`OpfsStorage` keeps files that belong to this site, in the person's own
browser. Nothing on the screen has changed yet: no screen reads the
channel.

## 3. Show the list

A screen is a component with a [route](/structure/routing). This one
reads the channel, and keeps the search words to itself:

```tsx
// src/GlazeList.tsx
import type { UiChild } from 'gesso-core';
import { Badge, TextInput } from 'gesso-components';
import {
  bind,
  computed,
  Each,
  internalState,
  route,
  Show,
  type ComponentContext,
  type Inputs,
  type OutletProps
} from 'gesso-framework';

import { Glazes } from './glazes';

export const GlazeList = route({ path: '/', component: GlazeListScreen });

function GlazeListScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const { list, opening } = ctx.channel(Glazes).view;
  const query = internalState('');
  const shown = computed(() => {
    const words = query.value.trim().toLowerCase();
    return list.value.filter(glaze => glaze.name.toLowerCase().includes(words));
  });
  const none = computed(() => !opening.value && shown.value.length === 0);

  return (
    <column gap={16} flex={1} minHeight={0}>
      <TextInput label="Find a glaze" {...bind(query)} />
      <Show when={opening}>{() => <text text="Opening your notes…" color="textMuted" />}</Show>
      <Show when={none}>{() => <text text="No glaze to show." color="textMuted" />}</Show>
      <scrollview flex={1} minHeight={0} role="list" label="Glazes">
        <Each of={shown} by="id">
          {glaze => (
            <row role="listitem" gap={12} y="center" paddingY={10}>
              <row flex={1}>
                <text text={glaze.name} />
              </row>
              <text text={`${glaze.temperature} °C`} textStyle="bodySmall" color="textMuted" />
              <Badge label={glaze.result} tone={glaze.result === 'Keep' ? 'accent' : 'neutral'} />
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}
```

The function runs once. `shown` is a `computed`, so it follows the list
and the search words, and `Each` changes only the rows that differ.

Now replace the whole of `App.tsx`. The root sets the theme, and holds
what every screen shares:

```tsx
// src/App.tsx
import { darkTheme, lightTheme, percent, type UiChild } from 'gesso-core';
import { Alert, ContextMenus } from 'gesso-components';
import { computed, RouterOutlet, ShellService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { Glazes } from './glazes';

export function App(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const { colorScheme } = ctx.inject(ShellService);
  const theme = computed(() => (colorScheme.value === 'dark' ? darkTheme : lightTheme));
  const { problem } = ctx.channel(Glazes).view;

  return (
    <ContextMenus>
      <column
        theme={theme}
        textStyle={computed(() => theme.value.typography.body)}
        backgroundColor="background"
        width={percent(100)}
        height={percent(100)}
        padding={24}
        x="center">
        <column gap={24} width={percent(100)} maxWidth={560} flex={1} minHeight={0}>
          <row gap={12} y="center">
            <text text="Glaze notes" textStyle="headline" flex={1} />
          </row>
          <Show when={problem}>
            {() => (
              <Alert
                title="Your notes are not being saved"
                message={computed(() => problem.value ?? '')}
                tone="danger"
              />
            )}
          </Show>
          <RouterOutlet />
        </column>
      </column>
    </ContextMenus>
  );
}
```

`RouterOutlet` is where the current screen goes. The alert appears if the
browser refuses to store anything, as some do in a private window.

Then replace the whole of `worker.ts`, which registers the channel and
the route. Until you do, the open page shows an error, because the screen
asks for a channel that nothing has registered:

```ts
// src/worker.ts
import { agentConfirmDialog } from 'gesso-components';
import { renderRoot } from 'gesso-framework';

import { App } from './App';
import { GlazeList } from './GlazeList';
import { Glazes } from './glazes';

renderRoot(App)
  .useChannel(Glazes)
  .useRoutes({ routes: [GlazeList], notFound: GlazeList })
  .useAgentConfirm(agentConfirmDialog());
```

The counter's channel has no reader left, so delete its file:

```bash
rm src/clicks.ts
```

Reload the page. Three glazes are on the list. Type `blue` into **Find a
glaze**, and one is left.

## 4. Open one glaze

The second screen reads the glaze's id from the url:

```tsx
// src/GlazePage.tsx
import { percent, type UiChild } from 'gesso-core';
import { Link, NumberInput, SegmentedControl, TextArea } from 'gesso-components';
import {
  computed,
  Each,
  route,
  RouterService,
  Show,
  to,
  type ComponentContext,
  type Inputs,
  type OutletProps
} from 'gesso-framework';

import { GlazeList } from './GlazeList';
import { Glazes, RESULTS, type Result } from './glazes';

export const GlazePage = route({ path: '/glazes/:id', component: GlazePageScreen });

const RESULT_OPTIONS = RESULTS.map(result => ({ value: result, label: result }));

function GlazePageScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const glazes = ctx.channel(Glazes);
  const params = ctx.inject(RouterService).observeParams(GlazePage);
  const glaze = computed(() => glazes.view.list.value.find(each => each.id === params.value?.id));
  const shown = computed(() => (glaze.value === undefined ? [] : [glaze.value.id]));
  const missing = computed(() => !glazes.view.opening.value && glaze.value === undefined);

  return (
    <column gap={16}>
      <row>
        <Link label="All glazes" to={to(GlazeList)} />
      </row>
      <Show when={missing}>{() => <text text="There is no glaze here." color="textMuted" />}</Show>
      <Each of={shown} by={id => id}>
        {id => (
          <column gap={16} width={percent(100)}>
            <text text={computed(() => glaze.value?.name ?? '')} textStyle="title" />
            <NumberInput
              label="Temperature in °C"
              min={600}
              max={1400}
              step={10}
              value={computed(() => glaze.value?.temperature ?? 600)}
              onChange={temperature => glazes.send.change(id, { temperature })}
            />
            <SegmentedControl
              label="Result"
              options={RESULT_OPTIONS}
              value={computed(() => glaze.value?.result ?? 'Untested')}
              onChange={result => glazes.send.change(id, { result: result as Result })}
            />
            <TextArea
              label="Notes"
              defaultValue={glaze.value?.note}
              onChange={note => glazes.send.change(id, { note })}
            />
          </column>
        )}
      </Each>
    </column>
  );
}
```

Two things here are worth a second look:

- **The controls do not write to the glaze.** They send a command, the
  worker changes the list, and the change comes back through the channel.
  The list screen and the saved file follow without being told.
- **The note has a `defaultValue`, and the others have a `value`.** The
  field keeps its own text while someone types, and sends each change. A
  `value` from another worker could come back a few letters old and
  replace what they just typed. `Each` has one row, keyed by the id, so
  another glaze gets a new field with its own note.

Now make each name on the list a link. In a change like this one, take out
the lines marked `-` and put in the lines marked `+`. A `// …` stands for
lines that you leave as they are:

```diff
 // src/GlazeList.tsx
 // …
-import { Badge, TextInput } from 'gesso-components';
+import { Badge, Link, TextInput } from 'gesso-components';
 // …
   Show,
+  to,
   type ComponentContext,
 // …
+import { GlazePage } from './GlazePage';
 import { Glazes } from './glazes';
 // …
-                <text text={glaze.name} />
+                <Link label={glaze.name} to={to(GlazePage, { id: glaze.id })} />
```

And register the route:

```diff
 // src/worker.ts
 // …
 import { GlazeList } from './GlazeList';
+import { GlazePage } from './GlazePage';
 // …
-  .useRoutes({ routes: [GlazeList], notFound: GlazeList })
+  .useRoutes({ routes: [GlazeList, GlazePage], notFound: GlazeList })
```

Reload, and open **Rutile blue**. Set its result to **Keep** and write a
note. Then reload the page: you are still on Rutile blue, and both are
there. The browser's Back button goes to the list.

## 5. Add a glaze

`form` holds the fields and their rules. It shows a message under a field
that is wrong, and does not submit until every rule passes:

```tsx
// src/NewGlaze.tsx
import type { UiChild } from 'gesso-core';
import { Button, field, form, Link, NumberInput, range, required, TextArea, TextInput } from 'gesso-components';
import { route, RouterService, to, type ComponentContext, type Inputs, type OutletProps } from 'gesso-framework';

import { GlazeList } from './GlazeList';
import { Glazes } from './glazes';

export const NewGlaze = route({ path: '/new', component: NewGlazeScreen });

function NewGlazeScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const glazes = ctx.channel(Glazes);
  const router = ctx.inject(RouterService);
  const draft = form(
    ctx,
    {
      name: field({ initial: '', validate: [required('Give the glaze a name')] }),
      temperature: field({ initial: 1220, validate: [range(600, 1400, 'Use 600 to 1400 °C')] }),
      note: field({ initial: '' })
    },
    {
      onSubmit: values => {
        glazes.send.add({ ...values, id: `glaze-${Date.now()}`, result: 'Untested' });
        router.go(GlazeList);
      }
    }
  );

  return (
    <column gap={16}>
      <row>
        <Link label="All glazes" to={to(GlazeList)} />
      </row>
      <text text="New glaze" textStyle="title" />
      <TextInput label="Name" {...draft.fields.name.bind()} />
      <NumberInput label="Temperature in °C" step={10} {...draft.fields.temperature.bind()} />
      <TextArea label="Notes" {...draft.fields.note.bind()} />
      <row>
        <Button label="Add glaze" variant="filled" tone="accent" onClick={() => void draft.submit()} />
      </row>
    </column>
  );
}
```

Put a link to it beside the title, where every screen shows it:

```diff
 // src/App.tsx
 // …
-import { Alert, ContextMenus } from 'gesso-components';
-import { computed, RouterOutlet, ShellService, Show, type ComponentContext, type Inputs } from 'gesso-framework';
+import { Alert, ContextMenus, Link } from 'gesso-components';
+import { computed, RouterOutlet, ShellService, Show, to, type ComponentContext, type Inputs } from 'gesso-framework';

 import { Glazes } from './glazes';
+import { NewGlaze } from './NewGlaze';
 // …
             <text text="Glaze notes" textStyle="headline" flex={1} />
+            <Link label="New glaze" to={to(NewGlaze)} />
```

And register the route:

```diff
 // src/worker.ts
 // …
 import { Glazes } from './glazes';
+import { NewGlaze } from './NewGlaze';
 // …
-  .useRoutes({ routes: [GlazeList, GlazePage], notFound: GlazeList })
+  .useRoutes({ routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList })
```

Reload, press **New glaze**, and press **Add glaze** with the name empty:
nothing is added, and the field says why. Give it a name and press again.
The glaze is at the top of the list.

## 6. Ask before deleting

A deleted note cannot come back, so ask first. Add what the question
needs to `GlazePage.tsx`:

```diff
 // src/GlazePage.tsx
 // …
-import { Link, NumberInput, SegmentedControl, TextArea } from 'gesso-components';
+import { Button, Dialog, Link, NumberInput, SegmentedControl, TextArea } from 'gesso-components';
 // …
   Each,
+  internalState,
   route,
 // …
-  const params = ctx.inject(RouterService).observeParams(GlazePage);
+  const router = ctx.inject(RouterService);
+  const params = router.observeParams(GlazePage);
 // …
   const missing = computed(() => !glazes.view.opening.value && glaze.value === undefined);
+
+  const asking = internalState(false);
+  let confirmed = false;
+  const closed = () => {
+    asking.value = false;
+    if (confirmed && glaze.value !== undefined) {
+      glazes.send.remove(glaze.value.id);
+      router.go(GlazeList, { replace: true });
+    }
+  };
```

Then the button, after the notes, and the dialog, after the `Each`:

```diff
 // src/GlazePage.tsx
 // …
               onChange={note => glazes.send.change(id, { note })}
             />
+            <row>
+              <Button label="Delete" variant="outlined" tone="danger" onClick={() => (asking.value = true)} />
+            </row>
           </column>
         )}
       </Each>
+      <Dialog
+        open={asking}
+        title={computed(() => `Delete ${glaze.value?.name}?`)}
+        description="Its notes go with it."
+        onClose={closed}
+        footer={
+          <row gap={8} x="end" width={percent(100)}>
+            <Button label="Keep it" variant="plain" onClick={() => (asking.value = false)} />
+            <Button
+              label="Delete it"
+              variant="filled"
+              tone="danger"
+              onClick={() => {
+                confirmed = true;
+                asking.value = false;
+              }}
+            />
+          </row>
+        }
+      />
     </column>
   );
 }
```

`onClose` runs however the dialog closes: **Keep it**, **Delete it** or
the Escape key. So it deletes only when **Delete it** set `confirmed`.
`replace` takes the deleted glaze's url out of the history, so Back does
not go to it.

Open **Iron red** and press **Delete**. Press Escape, and it stays. Press
**Delete** and then **Delete it**, and it is gone from the list.

## 7. Test it

`gesso-testing` runs the real app with no browser, and finds things as a
screen reader does, by role and name. Install it with its test runner:

```bash
npm install --save-dev gesso-testing vitest@4
```

This test adds a glaze, then opens the app a second time on the same
store:

```ts
// src/App.spec.ts
import { createChannelRegistry, createComponent, MemoryStorage } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import { expect, test, vi } from 'vitest';

import { App } from './App';
import { glazeBook } from './glazeBook';
import { GlazeList } from './GlazeList';
import { GlazePage } from './GlazePage';
import { NewGlaze } from './NewGlaze';

function open(storage: MemoryStorage) {
  return renderTest(createComponent(App, {}), {
    channels: createChannelRegistry([glazeBook(storage)]).registry,
    routes: { routes: [GlazeList, GlazePage, NewGlaze], notFound: GlazeList }
  });
}

test('a new glaze is on the list, and still there the next time', async () => {
  const storage = new MemoryStorage();
  const app = open(storage);
  app.fireEvent.click(app.getByRole('link', { name: 'New glaze' }));
  app.fireEvent.focus(await app.findByRole('textbox', { name: 'Name' }));
  app.fireEvent.type('Oribe green');
  app.fireEvent.click(app.getByRole('button', { name: 'Add glaze' }));
  await app.findByRole('link', { name: 'Oribe green' });

  // A change is written a moment after it is made.
  await vi.waitFor(async () => expect((await storage.read('glazes')).value).toContain('Oribe green'));
  const again = open(storage);
  await again.findByRole('link', { name: 'Oribe green' });
});
```

`glazeBook` takes its store as an argument for this reason: the test
gives it one in memory, and nothing else about the app is different. Run
it:

```bash
npx vitest run
```

One test passes. [Testing](/guide/testing) has the other queries and
events.

## 8. Build it

Check the types, build the app and serve the result:

```bash
npm run typecheck
npm run build
npm run preview
```

The preview has the three samples and not your own glazes. That is right:
it runs on another port, and a browser keeps each address's data apart.

`dist` holds plain files that any web host can serve, with two
conditions:

- **Every url answers with `index.html`.** `/glazes/celadon` is a screen
  in your app, not a file, so a host without this rule shows its own "not
  found" page when someone reloads there. Hosts call it a rewrite, or a
  single-page app fallback.
- **It is served over `https`.** Browsers give storage only to a secure
  page. `localhost` counts as one.

## What it does not do

- The notes are in one browser, on one computer. To share them, let
  `glazeBook` read and write a server. The screens do not change.
- Two open tabs do not see each other's changes until they reload, and
  the last one to save wins.
- A change is saved about a quarter of a second after it is made, so one
  made just before the tab closes can be lost.

## If something goes wrong

[Troubleshooting](/guide/troubleshooting) starts from what you see: a
blank page, a value that does not change, an error message. To compare
your files with working ones, look at the [finished
app](https://github.com/kevinpbaker/gesso/tree/main/apps/docs/src/examples/tutorial).

## Next

The app you built is ready for more. [Loading, failing, and
saving](/recipes/loading-and-saving) puts a server behind it, [reporting
errors](/tooling/reporting-errors) tells you when it breaks for someone,
and [agents and MCP](/structure/agents-and-mcp) shows what the comments
in `glazes.ts` already do: they let an AI agent add a glaze, and make it
ask you before it deletes one.
