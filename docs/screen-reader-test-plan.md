# Screen reader test plan

No screen reader has been run against Gesso. The gates prove the information reaches each platform's accessibility API: `pnpm check:a11y` reads Chrome's computed tree, and `pnpm check:a11y:webkitgtk` drives WebKitGTK with real keys and reads AT-SPI. Neither can say what a person hears. This is the session that would, written so one person can run it in a day and leave results the next person can compare with.

It covers four readers, each in the engines Gesso ships in on that platform:

| Platform | Reader                   | Engines                                           |
| -------- | ------------------------ | ------------------------------------------------- |
| macOS    | VoiceOver                | Safari, Chrome, an Electrobun window (WKWebView)  |
| Windows  | NVDA (current), Narrator | Chrome, Edge, an Electrobun window (WebView2)     |
| Linux    | Orca                     | Chrome, Firefox, an Electrobun window (WebKitGTK) |

Firefox on macOS and Windows is left out of the first pass: it reads the same mirror through the same ARIA, and the engines above already span the three accessibility APIs (NSAccessibility, UIA and IAccessible2, AT-SPI).

## What is under test

The mirror (`packages/framework/src/app/SemanticsMirror.ts`) is a tree of transparent elements over the canvas, one per semantics record, carrying that record's ARIA. A reader reads those elements. Three things there are unusual enough to be where a reader disagrees with Chrome's tree:

- **Focus is moved by the app, then echoed.** The app owns Tab order; the mirror moves DOM focus to follow it. A reader that moves its own cursor sends a `focus` back, and the app may refuse it (a dialog's focus trap). Watch for a reader whose cursor and the app's focus ring disagree.
- **A focused text field is the hidden textarea**, described with the field's record (role, name, `aria-activedescendant`, `aria-controls`), because only that element can take an IME. Watch for a field announced as "edit text, blank" or without its name.
- **Live regions say their text as content and as label.** `status` and `alert` announce on change. Watch for silence, and for announcements twice.

## Setup

1. On the machine under test, check out the branch and run `pnpm install`, then `pnpm dev` for the playground at `http://localhost:5173`.
2. For the native window: `pnpm create gesso-app reader-test --template electrobun --local` inside the checkout, then `hutch install` and `hutch run dev` in the new project (see `apps/docs/structure/gesso-on-electrobun.md`).
3. Turn the reader on with its defaults. Note its version, the OS version and the engine's version at the top of the results.
   - VoiceOver: Cmd+F5. Use the VO keys (Ctrl+Option) and, separately, Quick Nav off.
   - NVDA: browse mode is on in a web page by default; the steps say when to switch to focus mode (NVDA+Space).
   - Narrator: Ctrl+Win+Enter. Scan mode with Caps Lock+Space.
   - Orca: Super+Alt+S, or `orca` from a terminal. On Hyprland, start it from a terminal in the session.
4. Record the screen with sound if you can. A recording settles arguments later.

## The routes

The committed reports in `apps/playground/accessibility/` are the script: each row is a thing a reader can reach and the name it should speak. Open each route, then do the tasks below in order.

### `/#example-signin` (a passcode keypad)

1. Load the page and let the reader read from the top. Expect "Welcome back", "Signed in as kevin", the status, and the keypad's buttons.
2. Tab to the keypad. Expect "Passcode keypad, group" and then "1, button".
3. Press Space, then Enter on the next button. Expect the status to announce "Passcode, 1 of 6 digits entered" and then "2 of 6". **Record whether the status speaks, and whether it speaks twice.**
4. Tab to "Remember this device". Expect "switch, on" (or the reader's word for it). Press Space. Expect "off".
5. With the reader's own navigation (VO+Right, NVDA's arrow keys in browse mode, Orca's arrows), walk the keypad. Expect each digit in order, then "Forgot passcode", "0", "Delete".
6. Activate a button with the reader's own command (VO+Space, NVDA Enter in browse mode, Narrator Caps Lock+Enter, Orca's Enter on the object). Expect the digit entered once, not twice.

### `/#example-notes` (a list and two text fields)

1. Tab to "New note" and on into the list. Expect "Notes, list" and each item with "level 1".
2. Tab to "Note title". Expect "Note title, edit text, Welcome to Gesso notes" (wording varies). **Record if the field is announced without its name or value.**
3. Type a word. Expect each character echoed. Then Shift+Home to select. Expect the selection read.
4. Switch to NVDA focus mode / VoiceOver interaction if the reader did not on its own, and arrow through "Note body". Expect the line read at the caret.
5. On a Mac or with an IME available: switch to Japanese input, type "nihon", pick a candidate. Expect the candidate list read and the committed text read once.
6. Press the Menu key or Shift+F10 on a list item. Expect the app's menu, announced as a menu, and not the engine's own. VoiceOver: VO+Shift+M asks for the same menu.

### `/#example-transitions` (cards of images and buttons)

1. Walk the first card with the reader's navigation. Expect "Deep House Vol.1, group", the image's name, "Save to your library, button", and the rest of the row from the report.
2. Tab through the card's buttons, then on to the next card. Expect the reader's cursor to stay with the focus ring while cards animate. **Record any time the reader announces a position or rectangle away from what is drawn.**
3. Scroll the page with the reader's own command (VO+Shift+Down then arrows, NVDA's browse arrows). Expect content past the first screen to be reachable, and the reader's cursor to stay on what it reads as the page moves.

### `/#example-…` (a slider, a number field and a long list)

The docs site's Slider, NumberInput and LazyList pages have these on their own.

1. Without moving focus to it, step the slider with the reader's command (VO+Up and VO+Down, TalkBack's volume keys or swipe, NVDA in focus mode the arrow keys). Expect the new value read, and the value of nothing else changed. Firefox passes no such command on; expect nothing there but from the arrow keys.
2. The same for the number field. In Chrome expect nothing from the command, and use the buttons on each side.
3. In the list, read on from the last row in sight. Expect the list to scroll and the next row to follow, a hundred rows down. **Record where reading on stops, if it does.**
4. Scroll the list by a page (three fingers in VoiceOver on a phone, two in TalkBack). Expect the rows read after it to be the ones drawn.

### The Electrobun scaffold

1. With the window opened and nothing clicked, press Tab. Expect "Count, button". **This failed in September on Linux; record exactly what happens, including whether any sound or focus change at all occurs.**
2. Press Space. Expect the count, read by the reader if it is in a live region, and visible on screen as one higher.
3. Tab to "New window" and press Enter. A second window opens. Expect the reader to move to it and read its first control.
4. Resize the window by dragging its edge, or float and resize it on a tiling compositor. Then use the reader's "where am I" or a mouse-over read (VoiceOver: VO+F2 twice shows the cursor's rectangle; Orca: flat review) on "Count". Expect the rectangle on the drawn button.
5. Switch the desktop between light and dark (System Settings, or `gsettings set org.gnome.desktop.interface color-scheme prefer-dark` on Linux). Expect the window to follow within a moment, and the reader to keep its place.

## Recording the results

Copy this table into the results, one per reader and engine, and fill every cell: **pass**, **fail** with what was heard, or **not run** with why.

| Route / step | Expected | Heard | Result |
| ------------ | -------- | ----- | ------ |
| signin 1     |          |       |        |

Then:

- Each failure becomes an issue, with the reader, engine, versions, the step and the recording's timestamp. Label it `accessibility`.
- `PROOF.md`'s "No screen reader has been run" line is rewritten to say which readers were run, when, and what failed.
- The engine table in `apps/docs/structure/gesso-on-electrobun.md` gets a row for each reader that was run in a native window.

## Order of work

Orca first, because the WebKitGTK gate already reads the same tree Orca does and the September findings are on Linux: it is the cheapest place to learn whether the gate and a reader agree. Then NVDA, which most screen reader users on Windows use. Then VoiceOver in Safari and in a WKWebView window. Narrator last, as a check on UIA rather than a separate audience.
