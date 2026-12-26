"""A Linux panel's half of a tray, for the desktop check: Xvfb has no panel.

An application shows a tray icon by registering it, over D-Bus, with
whatever owns org.kde.StatusNotifierWatcher, and its menu is an object the
panel reads and says clicks to (com.canonical.dbusmenu). This is as much of
a panel as that takes. It prints `ready`, and then, for each line `choose
<label>` it is sent, chooses that item and prints `chosen`, or says why not.

It is the file manager too, and whoever shows a count on an application's
icon: sent `shown` or `badge`, it prints what it was last told.
"""

import sys

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

WATCHER = "org.kde.StatusNotifierWatcher"
MENU = "com.canonical.dbusmenu"
INTERFACE = Gio.DBusNodeInfo.new_for_xml(
    """
<node><interface name="org.kde.StatusNotifierWatcher">
  <method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method>
  <method name="RegisterStatusNotifierHost"><arg type="s" direction="in"/></method>
  <property name="RegisteredStatusNotifierItems" type="as" access="read"/>
  <property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
  <property name="ProtocolVersion" type="i" access="read"/>
</interface></node>
"""
).interfaces[0]

FILES = "org.freedesktop.FileManager1"
FILE_MANAGER = Gio.DBusNodeInfo.new_for_xml(
    """
<node><interface name="org.freedesktop.FileManager1">
  <method name="ShowItems"><arg type="as" direction="in"/><arg type="s" direction="in"/></method>
</interface></node>
"""
).interfaces[0]

bus = Gio.bus_get_sync(Gio.BusType.SESSION)
items = []
told = {"shown": "nothing", "badge": "nothing"}


def say(text):
    print(text, flush=True)


def ask(name, path, interface, method, arguments):
    return bus.call_sync(name, path, interface, method, arguments, None, Gio.DBusCallFlags.NONE, 5000, None).unpack()


def on_call(_bus, sender, _path, _interface, method, arguments, invocation):
    if method == "RegisterStatusNotifierItem":
        # Ayatana's library sends the object's path, and others a bus name.
        given = arguments.unpack()[0]
        items.append((sender, given if given.startswith("/") else "/StatusNotifierItem"))
    invocation.return_value(None)


def on_files(_bus, _sender, _path, _interface, _method, arguments, invocation):
    told["shown"] = " ".join(arguments.unpack()[0])
    invocation.return_value(None)


def on_count(_bus, _sender, _path, _interface, _signal, arguments):
    uri, properties = arguments.unpack()
    told["badge"] = f"{uri} {properties['count']} {properties['count-visible']}"


def on_property(_bus, _sender, _path, _interface, name):
    return {
        "RegisteredStatusNotifierItems": GLib.Variant("as", [name + path for name, path in items]),
        "IsStatusNotifierHostRegistered": GLib.Variant("b", True),
        "ProtocolVersion": GLib.Variant("i", 0),
    }[name]


def find(node, label):
    number, properties, children = node
    # An underscore marks a mnemonic, and a doubled one is itself.
    if properties.get("label", "").replace("__", "_") == label:
        return number
    return next((found for child in children if (found := find(child, label)) is not None), None)


def choose(label):
    if not items:
        return "no tray icon is registered"
    name, path = items[-1]
    menu = ask(
        name, path, "org.freedesktop.DBus.Properties", "Get", GLib.Variant("(ss)", ("org.kde.StatusNotifierItem", "Menu"))
    )[0]
    _revision, layout = ask(name, menu, MENU, "GetLayout", GLib.Variant("(iias)", (0, -1, ["label"])))
    number = find(layout, label)
    if number is None:
        return f"no item says {label}: {layout}"
    ask(name, menu, MENU, "Event", GLib.Variant("(isvu)", (number, "clicked", GLib.Variant("i", 0), 0)))
    return "chosen"


def on_input(source, _condition):
    line = source.readline()
    if not line:
        loop.quit()
        return False
    asked = line.strip()
    try:
        say(told[asked] if asked in told else choose(asked.removeprefix("choose ")))
    except GLib.Error as error:
        say(str(error))
    return True


bus.register_object("/StatusNotifierWatcher", INTERFACE, on_call, on_property, None)
bus.register_object("/org/freedesktop/FileManager1", FILE_MANAGER, on_files, None, None)
Gio.bus_own_name_on_connection(bus, FILES, Gio.BusNameOwnerFlags.NONE, None, None)
bus.signal_subscribe(
    None, "com.canonical.Unity.LauncherEntry", "Update", None, None, Gio.DBusSignalFlags.NONE, on_count
)
Gio.bus_own_name_on_connection(bus, WATCHER, Gio.BusNameOwnerFlags.NONE, lambda *_: say("ready"), None)
GLib.io_add_watch(sys.stdin, GLib.IO_IN | GLib.IO_HUP, on_input)
loop = GLib.MainLoop()
loop.run()
