"""Somewhere to drop files on Linux, for the desktop check: Xvfb has no file manager.

A window at the place it is given, that takes what a file manager takes of a
drag: a list of addresses. It prints `ready`, and then, for each drop, the
files it was handed as JSON, each with its name and what is in it, or what
the drag had instead.
"""

import json
import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk  # noqa: E402

LIST = "text/uri-list"


def say(what):
    print(json.dumps(what), flush=True)


def motion(_window, context, _x, _y, time):
    offered = [target.name() for target in context.list_targets()]
    Gdk.drag_status(context, Gdk.DragAction.COPY if LIST in offered else 0, time)
    return True


def drop(window, context, _x, _y, time):
    offered = [target.name() for target in context.list_targets()]
    if LIST not in offered:
        Gtk.drag_finish(context, False, False, time)
        say({"offered": offered})
        return True
    window.drag_get_data(context, Gdk.Atom.intern(LIST, False), time)
    return True


def received(_window, context, _x, _y, data, _info, time):
    files = {}
    for address in data.get_uris():
        file = Gio.File.new_for_uri(address)
        try:
            files[file.get_basename()] = file.load_contents(None)[1].decode()
        except GLib.Error as error:
            files[address] = error.message
    Gtk.drag_finish(context, True, False, time)
    say({"files": files})


x, y, width, height = map(int, sys.argv[1:5])
target = Gtk.Window(type=Gtk.WindowType.POPUP)
target.set_default_size(width, height)
target.move(x, y)
target.add(Gtk.Label(label="Drop files here"))
target.drag_dest_set(0, [], Gdk.DragAction.COPY)
target.connect("drag-motion", motion)
target.connect("drag-drop", drop)
target.connect("drag-data-received", received)
target.show_all()
GLib.idle_add(lambda: say("ready"))
Gtk.main()
