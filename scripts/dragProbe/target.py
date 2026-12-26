"""Takes whatever is dropped on it, and says what came: a GTK window."""
import json, sys
import gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, Gdk, GLib
x, y, w, h = map(int, sys.argv[1:5])
win = Gtk.Window(type=Gtk.WindowType.POPUP)
win.set_default_size(w, h)
win.move(x, y)
win.add(Gtk.Label(label="drop here"))
win.drag_dest_set(0, [], Gdk.DragAction.COPY | Gdk.DragAction.MOVE | Gdk.DragAction.LINK)
def say(o): print(json.dumps(o), flush=True)
state = {}
def motion(_w, ctx, _x, _y, time):
    Gdk.drag_status(ctx, Gdk.DragAction.COPY, time)
    return True
def drop(widget, ctx, _x, _y, time):
    state.clear(); state["left"] = [t.name() for t in ctx.list_targets()]; state["got"] = {}
    state["all"] = list(state["left"])
    ask(widget, ctx, time)
    return True
def ask(widget, ctx, time):
    if not state["left"]:
        Gtk.drag_finish(ctx, True, False, time)
        say({"dropped": state["got"]}); return
    name = state["left"][0]
    widget.drag_get_data(ctx, Gdk.Atom.intern(name, False), time)
def received(widget, ctx, _x, _y, data, _info, time):
    name = state["left"].pop(0)
    raw = data.get_data() or b""
    state["got"][name] = {"length": len(raw), "start": raw[:160].decode("utf-8", "replace")}
    ask(widget, ctx, time)
win.connect("drag-motion", motion); win.connect("drag-drop", drop); win.connect("drag-data-received", received)
win.show_all()
GLib.idle_add(lambda: say("ready"))
Gtk.main()
