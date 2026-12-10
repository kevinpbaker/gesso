"""
One page in WebKitGTK, with real input, for `check-input-latency.ts`.

WebKitGTK is the engine Electrobun's Linux build runs a Gesso app in, and
the nearest thing to Safari a Linux machine has. It has no DevTools
protocol and no WebDriver here, so this drives it the way GTK would: a
window with a `WebKitWebView`, and GDK scroll, button and motion events
given to that view, which reach the page through WebKit's own UI process
to web process path, as a mouse's or a trackpad's do.

    python3 scripts/lib/webkitgtk.py URL PLAN_JSON

PLAN_JSON is one gesture (see `Gesture` in `check-input-latency.ts`).
The page must define `window.latencyProbe`. Prints one line, `RESULT `
and what `latencyProbe.finish()` returned, or `ERROR ` and why.

Needs PyGObject and WebKit2GTK 4.1 (`python-gobject`, `webkit2gtk-4.1`).
"""

import json
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, GLib, Gtk, WebKit2  # noqa: E402

URL = sys.argv[1]
PLAN = json.loads(sys.argv[2])
# GTK's smooth scroll delta is in lines; WebKitGTK makes a line this many pixels.
PIXELS_PER_LINE = 40

# The window's app id (Wayland) and class (X11), for a compositor rule to place it by.
GLib.set_prgname(PLAN.get("appId", "gesso-latency"))

view = WebKit2.WebView()
settings = view.get_settings()
settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
window = Gtk.Window()
window.set_default_size(PLAN.get("width", 700), PLAN.get("height", 560))
window.add(view)
window.show_all()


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


def device():
    return Gdk.Display.get_default().get_default_seat().get_pointer()


def send(event):
    event.set_device(device())
    event.set_source_device(device())
    view.event(event)


def scroll(x, y, dy):
    event = Gdk.Event.new(Gdk.EventType.SCROLL)
    event.scroll.window = view.get_window()
    event.scroll.time = Gdk.CURRENT_TIME
    event.scroll.x = x
    event.scroll.y = y
    event.scroll.direction = Gdk.ScrollDirection.SMOOTH
    event.scroll.delta_x = 0.0
    event.scroll.delta_y = dy / PIXELS_PER_LINE
    send(event)


def button(kind, x, y):
    event = Gdk.Event.new(kind)
    event.button.window = view.get_window()
    event.button.time = Gdk.CURRENT_TIME
    event.button.x = x
    event.button.y = y
    event.button.button = 1
    event.button.state = Gdk.ModifierType.BUTTON1_MASK if kind == Gdk.EventType.BUTTON_RELEASE else 0
    send(event)


def motion(x, y, held):
    event = Gdk.Event.new(Gdk.EventType.MOTION_NOTIFY)
    event.motion.window = view.get_window()
    event.motion.time = Gdk.CURRENT_TIME
    event.motion.x = x
    event.motion.y = y
    event.motion.state = Gdk.ModifierType.BUTTON1_MASK if held else 0
    send(event)


def now_ms():
    return GLib.get_monotonic_time() / 1000


def run(aim):
    x = aim["x"]
    y = aim["y"] + PLAN.get("start", 0)
    intervals = PLAN["intervals"]
    speed = PLAN["speed"]
    started = [None]
    state = {"index": 0, "moved": 0.0, "last": None}

    def step():
        t = now_ms()
        if started[0] is None:
            started[0] = t
            state["last"] = t
        if t - started[0] >= PLAN["duration"]:
            if PLAN["kind"] == "drag":
                button(Gdk.EventType.BUTTON_RELEASE, x, y + state["moved"])
            GLib.timeout_add(PLAN.get("tail", 400), lambda: evaluate("latencyProbe.finish()", lambda r: finish("RESULT " + r)))
            return False
        # The distance the time since the last step covers at the gesture's speed.
        distance = speed * (t - state["last"])
        state["last"] = t
        if PLAN["kind"] == "wheel":
            scroll(x, y, distance)
        else:
            state["moved"] += distance
            motion(x, y + state["moved"], True)
        interval = intervals[state["index"] % len(intervals)]
        state["index"] += 1
        GLib.timeout_add(max(1, round(interval)), step)
        return False

    def begin(_):
        if PLAN["kind"] == "drag":
            motion(x, y, False)
            button(Gdk.EventType.BUTTON_PRESS, x, y)
        GLib.timeout_add(PLAN.get("lead", 200), lambda: step())

    evaluate("latencyProbe.start(), true", begin)


def wait_ready(tries=[0]):  # noqa: B006
    tries[0] += 1
    if tries[0] > 200:
        finish("ERROR the probe never drew")
        return False

    def answered(ready):
        if ready:
            evaluate("latencyProbe.aim()", lambda aim: GLib.timeout_add(500, lambda: run(aim)))
        else:
            GLib.timeout_add(100, wait_ready)

    evaluate("typeof latencyProbe !== 'undefined' && latencyProbe.ready()", answered)
    return False


view.load_uri(URL)
GLib.timeout_add(1000, wait_ready)
GLib.timeout_add(PLAN.get("timeout", 60000), lambda: finish("ERROR timed out"))
Gtk.main()
