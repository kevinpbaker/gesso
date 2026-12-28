"""
WebKitGTK with its spellchecker on, for `check-spelling-marks.ts`.

    python3 scripts/lib/webkitgtk_spelling.py URL

Opens the page in a GTK window and prints `OK` once it has drawn. Then it
takes one command a line on its standard input, and prints `OK`, a picture
as base64 where one was asked for, or `ERROR ` and why:

    press [control ]KEY    a key by its DOM name
    type TEXT              each character's key, 40 ms apart
    picture                what the window shows, as a PNG

The keys are real GDK key events, as in `webkitgtk_a11y.py`: WebKit checks
only what a person typed.
"""

import base64
import io
import sys

import cairo
import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, GLib, Gtk, WebKit2  # noqa: E402

GLib.set_prgname("gesso-spelling-check")
NAMES = {"Backspace": "BackSpace", "Enter": "Return"}

context = WebKit2.WebContext.get_default()
context.set_spell_checking_enabled(True)
context.set_spell_checking_languages(["en_US"])
view = WebKit2.WebView()
window = Gtk.Window()
window.set_default_size(800, 600)
window.add(view)
window.show_all()


def say(line):
    print(line, flush=True)


def key(keyval, control=False):
    display = Gdk.Display.get_default()
    found, entries = Gdk.Keymap.get_for_display(display).get_entries_for_keyval(keyval)
    keyboard = display.get_default_seat().get_keyboard()
    state = Gdk.ModifierType.CONTROL_MASK if control else 0
    if found and entries and entries[0].level == 1:
        state |= Gdk.ModifierType.SHIFT_MASK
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


def type_text(text):
    if text == "":
        say("OK")
        return False
    key(Gdk.unicode_to_keyval(ord(text[0])))
    GLib.timeout_add(40, type_text, text[1:])
    return False


def picture():
    def done(_view, result):
        try:
            surface = view.get_snapshot_finish(result)
            image = cairo.ImageSurface(cairo.FORMAT_ARGB32, surface.get_width(), surface.get_height())
            into = cairo.Context(image)
            into.set_source_surface(surface)
            into.paint()
            png = io.BytesIO()
            image.write_to_png(png)
            say("OK " + base64.b64encode(png.getvalue()).decode())
        except Exception as error:  # noqa: BLE001
            say("ERROR " + str(error))

    view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, done)


def command(_source, _condition):
    line = sys.stdin.readline()
    if line == "":
        Gtk.main_quit()
        return False
    verb, _, rest = line.rstrip("\n").partition(" ")
    if verb == "press":
        control = rest.startswith("control ")
        name = rest.removeprefix("control ")
        key(Gdk.keyval_from_name(NAMES.get(name, name)), control)
        GLib.timeout_add(150, lambda: (say("OK"), False)[1])
    elif verb == "type":
        type_text(rest)
    elif verb == "picture":
        picture()
    else:
        say("ERROR no such command: " + verb)
    return True


def ready(tries=0):
    def done(_view, result):
        value = view.evaluate_javascript_finish(result)
        if value.to_boolean():
            view.grab_focus()
            GLib.io_add_watch(sys.stdin, GLib.IO_IN | GLib.IO_HUP, command)
            GLib.timeout_add(500, lambda: (say("OK"), False)[1])
        elif tries > 300:
            say("ERROR the page never had its fields")
        else:
            GLib.timeout_add(100, ready, tries + 1)

    view.evaluate_javascript(
        "document.querySelector('[role=textbox][aria-label=Code]') !== null", -1, None, None, None, done
    )
    return False


view.load_uri(sys.argv[1])
GLib.timeout_add(500, ready)
# A driver nobody closed would hold a machine.
GLib.timeout_add(180_000, Gtk.main_quit)
Gtk.main()
