"""
The keyboard and the accessibility mirror in WebKitGTK, for
`check-webkitgtk-a11y.ts`.

WebKitGTK is the engine Electrobun's Linux windows run a Gesso app in.
This opens the probe page in a GTK window the way `webkitgtk.py` does and
gives the web view real GDK key events, which reach the page through
WebKit's own UI process to web process path, as a keyboard's do. Then it
resizes the window in steps, as a drag on its edge would, and reads back
where the mirror's elements are, both from the page and from AT-SPI, the
accessibility API Orca reads on Linux.

    python3 scripts/lib/webkitgtk_a11y.py URL

Prints `STEP <name> <json>` for each reading, then `DONE`, or `ERROR ` and
why. The script decides nothing; the driver compares.

Needs PyGObject, WebKit2GTK 4.1 and, for the AT-SPI readings, the AT-SPI
bus and its GObject bindings (`at-spi2-core`, `gir1.2-atspi-2.0`). Without
them the AT-SPI step prints `null`.
"""

import json
import subprocess
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, GLib, Gtk, WebKit2  # noqa: E402

URL = sys.argv[1]
WIDTH, HEIGHT = 800, 600

GLib.set_prgname("gesso-a11y-check")

view = WebKit2.WebView()
window = Gtk.Window()
window.set_default_size(WIDTH, HEIGHT)
window.add(view)
window.show_all()

# The AT-SPI reading runs in a process of its own: asking this process's
# own accessibility tree from inside its main loop would wait on itself.
# Every application is walked, because the page's tree belongs to
# WebKit's web process rather than to this one; the probe's two button
# names are what pick its buttons out.
ATSPI_READER = r"""
import json, gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi
found = []
def walk(node):
    try:
        role = node.get_role_name()
    except Exception:
        return
    # 'push button' up to AT-SPI 2.5x, 'button' from 2.60.
    if role in ('push button', 'button') and node.get_name() in ('Count', 'Other'):
        box = node.get_extents(Atspi.CoordType.WINDOW)
        found.append({'name': node.get_name(), 'x': box.x, 'y': box.y, 'width': box.width, 'height': box.height})
    for index in range(node.get_child_count()):
        child = node.get_child_at_index(index)
        if child is not None:
            walk(child)
desktop = Atspi.get_desktop(0)
for index in range(desktop.get_child_count()):
    app = desktop.get_child_at_index(index)
    if app is not None:
        walk(app)
if not found:
    import sys
    names = [desktop.get_child_at_index(i).get_name() for i in range(desktop.get_child_count()) if desktop.get_child_at_index(i) is not None]
    tree = []
    def outline(node, depth):
        if depth > 12 or len(tree) > 60:
            return
        try:
            tree.append('  ' * depth + node.get_role_name() + ':' + (node.get_name() or '') + ' (' + str(node.get_child_count()) + ')')
            for i in range(node.get_child_count()):
                child = node.get_child_at_index(i)
                if child is not None:
                    outline(child, depth + 1)
        except Exception as error:
            tree.append('  ' * depth + 'error: ' + str(error))
    for i in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(i)
        if app is not None:
            outline(app, 0)
    print('AT-SPI lists these applications and no probe buttons: ' + repr(names) + ' | ' + ' / '.join(tree), file=sys.stderr)
print(json.dumps(found))
"""

# What a screen reader asks of an element, through AT-SPI, on the probe's
# second screen: to be shown. In a process of its own for the reason above,
# which leaves it free to wait. Not a slider's value: WebKitGTK 2.52 refuses
# to set an ARIA slider's, and its web process ends itself as it does.
ATSPI_ACTOR = r"""
import json, time, gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi
desktop = Atspi.get_desktop(0)
def walk(node, wanted):
    try:
        if wanted(node):
            return node
        for index in range(node.get_child_count()):
            child = node.get_child_at_index(index)
            found = walk(child, wanted) if child is not None else None
            if found is not None:
                return found
    except Exception:
        pass
    return None
def named(name):
    # Asked again from the top each time: a row that scrolled away is another object when it comes back.
    Atspi.Accessible.clear_cache(desktop)
    for index in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(index)
        found = walk(app, lambda node: node.get_name() == name) if app is not None else None
        if found is not None:
            return found
    return None
def box(name):
    node = named(name)
    if node is None:
        return None
    at = node.get_extents(Atspi.CoordType.WINDOW)
    return {'name': name, 'x': at.x, 'y': at.y, 'width': at.width, 'height': at.height}
said = {}
def show(name):
    node = named(name)
    if node is None:
        return False
    node.scroll_to(Atspi.ScrollType.ANYWHERE)
    time.sleep(0.6)
    return True
said['farBefore'] = box('Line 35')
said['farAsked'] = show('Line 35')
said['far'] = box('Line 35')
# A lazy list: only what is near is there, and each row shown brings more.
def rows():
    found = []
    def note(node):
        name = node.get_name() or ''
        if name.startswith('Order '):
            found.append(int(name.split(' ')[1]))
        return False
    Atspi.Accessible.clear_cache(desktop)
    for index in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(index)
        if app is not None:
            walk(app, note)
    return found
reached = []
for _ in range(4):
    there = rows()
    if not there:
        break
    reached.append(max(there))
    show('Order ' + str(max(there)))
said['reached'] = reached
said['row'] = box('Order ' + str(reached[-1])) if reached else None
print(json.dumps(said))
"""


def finish(line):
    print(line, flush=True)
    Gtk.main_quit()


def evaluate(script, then):
    def done(webview, result):
        try:
            value = webview.evaluate_javascript_finish(result)
            then(json.loads(value.to_json(0)) if value is not None and not value.is_undefined() else None)
        except Exception as error:  # noqa: BLE001
            finish("ERROR " + str(error))

    view.evaluate_javascript(script, -1, None, None, None, done)


def key(name, state=0):
    """A key's press and release, as GDK delivers a keyboard's to the focused view."""
    display = Gdk.Display.get_default()
    keyval = Gdk.keyval_from_name(name)
    found, entries = Gdk.Keymap.get_for_display(display).get_entries_for_keyval(keyval)
    keyboard = display.get_default_seat().get_keyboard()
    for kind in (Gdk.EventType.KEY_PRESS, Gdk.EventType.KEY_RELEASE):
        event = Gdk.Event.new(kind)
        event.key.window = view.get_window()
        event.key.send_event = 1
        event.key.time = Gdk.CURRENT_TIME
        event.key.keyval = keyval
        event.key.state = state
        event.key.hardware_keycode = entries[0].keycode if found and entries else 0
        event.key.group = entries[0].group if found and entries else 0
        event.set_device(keyboard)
        event.set_source_device(keyboard)
        view.event(event)


def ask_atspi(script, seconds, then):
    """What an AT-SPI client printed, handed to `then`, or None. Not waited
    on: the client's questions are answered by this process's main loop."""
    try:
        reader = subprocess.Popen(
            [sys.executable, "-c", script], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True
        )
    except Exception:  # noqa: BLE001
        then(None)
        return
    started = GLib.get_monotonic_time()

    def poll():
        if reader.poll() is None:
            if GLib.get_monotonic_time() - started > seconds * 1_000_000:
                reader.kill()
                then(None)
                return False
            return True
        out, err = reader.communicate()
        if err.strip():
            print("ATSPI " + err.strip()[:4000], file=sys.stderr, flush=True)
        then(json.loads(out) if reader.returncode == 0 and out.strip() else None)
        return False

    GLib.timeout_add(50, poll)


def report(name, then):
    def read(state):
        print("STEP " + name + " " + state, flush=True)
        then()

    evaluate("a11yProbe.read()", read)


def later(ms, then):
    GLib.timeout_add(ms, lambda: (then(), False)[1])


def run():
    steps = []

    # The first key reaches a page nothing has focused yet, as the first
    # key in a freshly opened window does.
    steps.append(lambda next: report("loaded", next))
    steps.append(lambda next: (key("Tab"), later(300, next)))
    steps.append(lambda next: report("tab", next))
    steps.append(lambda next: (key("space"), later(300, next)))
    steps.append(lambda next: report("space", next))
    steps.append(lambda next: (key("Tab"), later(300, next)))
    steps.append(lambda next: (key("Return"), later(300, next)))
    steps.append(lambda next: report("tab-enter", next))
    steps.append(lambda next: (key("Tab", Gdk.ModifierType.SHIFT_MASK), later(300, next)))
    steps.append(lambda next: report("shift-tab", next))

    # A drag on the window's edge: a resize every 16 ms, then a rest.
    def drag(width, height):
        def go(next):
            sizes = []
            w, h = window.get_size()
            for index in range(1, 31):
                sizes.append((round(w + (width - w) * index / 30), round(h + (height - h) * index / 30)))

            def each(index=0):
                if index >= len(sizes):
                    later(1000, next)
                    return
                window.resize(*sizes[index])
                later(16, lambda: each(index + 1))

            each()

        return go

    def atspi(name):
        def go(next):
            def got(found):
                print("STEP atspi-" + name + " " + json.dumps(found), flush=True)
                next()

            ask_atspi(ATSPI_READER, 10, got)

        return go

    steps.append(atspi("before"))
    steps.append(drag(480, 380))
    steps.append(lambda next: report("narrower", next))
    steps.append(atspi("narrower"))
    steps.append(drag(1000, 700))
    steps.append(lambda next: report("wider", next))
    steps.append(atspi("wider"))

    # The second screen: something that scrolls, and a lazy list.
    def screen(name, next):
        def loaded(tries=0):
            if tries > 100:
                finish("ERROR the " + name + " screen never drew")
                return

            def answered(ready):
                if ready:
                    later(1000, next)
                else:
                    later(100, lambda: loaded(tries + 1))

            evaluate("typeof a11yProbe !== 'undefined' && a11yProbe.shows('Orders')", answered)

        view.load_uri(URL + "?screen=" + name)
        later(1000, loaded)

    def act(next):
        def got(found):
            print("STEP atspi-acted " + json.dumps(found), flush=True)
            next()

        ask_atspi(ATSPI_ACTOR, 40, got)

    def state(name, next):
        def read(value):
            print("STEP " + name + " " + value, flush=True)
            next()

        evaluate("a11yProbe.scrolled()", read)

    steps.append(lambda next: screen("scroll", next))
    steps.append(lambda next: (key("Tab"), later(300, next)))
    steps.append(lambda next: state("scroll-before", next))
    steps.append(act)
    steps.append(lambda next: state("scroll-after", next))

    def go(index=0):
        if index >= len(steps):
            finish("DONE")
            return
        steps[index](lambda: go(index + 1))

    go()


def wait_ready(tries=[0]):  # noqa: B006
    tries[0] += 1
    if tries[0] > 200:
        finish("ERROR the probe never drew its buttons")
        return False

    def answered(ready):
        if ready:
            view.grab_focus()
            later(500, run)
        else:
            later(100, wait_ready)

    evaluate("typeof a11yProbe !== 'undefined' && a11yProbe.ready()", answered)
    return False


view.load_uri(URL)
later(1000, wait_ready)
GLib.timeout_add(150000, lambda: finish("ERROR timed out"))
Gtk.main()
