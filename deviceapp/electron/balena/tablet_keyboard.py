"""Small Onboard 1.4.1 adapters for the Balena tablet shell.

Only geometry and input-purpose metadata cross the process boundary. Text,
passwords and application content never enter this protocol.
"""
import json
import os
import sys
import time
from gi.repository import GLib


def install():
    from Onboard.AutoShow import AutoShow
    from Onboard.AtspiStateTracker import AtspiStateTracker
    from Onboard.Keyboard import Keyboard, ButtonController
    from Onboard.KbdWindow import KbdWindow
    from Onboard.KeyGtk import RectKey
    from gi.repository import Pango

    # Keep large touch targets without stretching single-letter labels to fill
    # their height. Pango uses points at the default 96 dpi.
    original_font_size = RectKey.get_best_font_size
    def tablet_font_size(key, mod_mask):
        return min(original_font_size(key, mod_mask),
                   int(key.get_canvas_rect().h * 0.42 * 0.75 * Pango.SCALE))
    RectKey.get_best_font_size = tablet_font_size

    # Draw function icons on one 24-unit grid, independent of key width and
    # font glyph metrics. Keep text actions (Suchen, Weiter, ...) unchanged.
    icon_paths = {
        "BKSP": [[(9,5),(22,5),(22,19),(9,19),(2,12),(9,5)],
                 [(12,9),(18,15)], [(18,9),(12,15)]],
        "LFSH": [[(12,3),(22,13),(16,13),(16,21),(8,21),(8,13),(2,13),(12,3)]],
        "LEFT": [[(21,12),(3,12)], [(10,5),(3,12),(10,19)]],
        "RGHT": [[(3,12),(21,12)], [(14,5),(21,12),(14,19)]],
        "TAB": [[(3,12),(19,12)], [(12,5),(19,12),(12,19)], [(21,4),(21,20)]],
        "UP": [[(12,21),(12,3)], [(5,10),(12,3),(19,10)]],
        "DOWN": [[(12,3),(12,21)], [(5,14),(12,21),(19,14)]],
        "omat-action": [[(21,5),(21,14),(3,14)], [(9,8),(3,14),(9,20)]],
        "hide": [[(2,3),(22,3),(22,16),(2,16),(2,3)],
                 [(8,20),(12,23),(16,20)], [(7,13),(17,13)]]
                  + [[(x,y),(x+.4,y)] for y in (7,10) for x in (6,10,14,18)],
    }
    icon_paths["RTSH"] = icon_paths["LFSH"]

    def icon_for(key):
        if key.id == "omat-action" and key.get_label() != "↵":
            return None
        return icon_paths.get(key.id)

    original_image = RectKey.draw_image
    original_label = RectKey.draw_label
    def draw_tablet_icon(key, cr, lod):
        paths = icon_for(key)
        if paths is None:
            return original_image(key, cr, lod)
        rect = key.get_canvas_rect()
        size = min(rect.w, rect.h) * 0.36
        cr.save()
        cr.translate(rect.x + (rect.w-size)/2, rect.y + (rect.h-size)/2)
        cr.scale(size/24, size/24)
        cr.set_source_rgba(*key.get_label_color())
        cr.set_line_width(1.6)
        cr.set_line_cap(1)
        cr.set_line_join(1)
        for path in paths:
            cr.move_to(*path[0])
            for point in path[1:]:
                cr.line_to(*point)
            cr.stroke()
        if key.id in ("LFSH", "RTSH") and key.locked:
            cr.move_to(8,23)
            cr.line_to(16,23)
            cr.stroke()
        cr.restore()

    def draw_tablet_label(key, cr, lod):
        if icon_for(key) is None:
            original_label(key, cr, lod)
    RectKey.draw_image = draw_tablet_icon
    RectKey.draw_label = draw_tablet_label

    # Debounce focus loss, not typing: crossing between fields must not collapse
    # and re-expand the application's viewport.
    AutoShow.HIDE_REACTION_TIME = 0.35
    AutoShow.SHOW_REACTION_TIME = 0.04
    state = {"keyboard": None, "target": None, "context": {}, "received": 0,
             "purpose": None, "action": "enter", "geometry": None, "buffer": b""}

    def publish(window):
        visible = bool(window._visible)
        top = max(0, round(window.get_visible_rect().y)) if visible else 0
        value = (visible, top)
        if value != state["geometry"]:
            state["geometry"] = value
            print(json.dumps({"event": "geometry", "visible": visible, "top": top}), flush=True)
        return False

    original_visibility = KbdWindow.on_visibility_changed
    def visibility(window, visible):
        original_visibility(window, visible)
        publish(window)
    KbdWindow.on_visibility_changed = visibility
    original_init = KbdWindow.__init__
    def initialize_window(window, *args, **kwargs):
        original_init(window, *args, **kwargs)
        window.connect("configure-event", lambda *_: publish(window))
    KbdWindow.__init__ = initialize_window

    def apply_context():
        keyboard, target = state["keyboard"], state["target"]
        if not keyboard or not keyboard.layout or not target:
            return False
        attrs = target.get_attributes()
        context = state["context"]
        kind = context.get("type") or attrs.get("text-input-type", "text")
        mode = context.get("inputMode", "")
        numeric = kind in ("number", "tel") or mode in ("numeric", "decimal", "tel")
        action = context.get("action") or ("search" if kind == "search" else "enter")
        state["action"] = action
        purpose = (numeric, kind, mode)
        if purpose != state["purpose"]:
            state["purpose"] = purpose
            keyboard.active_layer_index = 2 if numeric else 0
            keyboard._layer_locked = numeric
            keyboard.invalidate_visible_layers()
        label = {"search": "Suchen", "next": "Weiter", "previous": "Zurück",
                 "done": "Fertig", "go": "Los", "send": "Senden"}.get(action, "↵")
        for key in keyboard.layout.iter_global_keys():
            if key.id == "omat-action":
                key.labels = {0: label}
                key.configure_label(0)
                key.invalidate_label_extents()
            elif key.id == "euro":
                char = "." if kind in ("email", "url") or mode in ("email", "url") else "€"
                key.code = char
                key.labels = {0: char}
                key.configure_label(0)
                key.invalidate_label_extents()
        for view in keyboard._layout_views:
            view.invalidate_font_sizes()
        keyboard.invalidate_ui()
        keyboard.commit_ui_updates()
        return False

    def focus_changed(target):
        state["target"] = target
        if time.monotonic() - state["received"] > 0.5:
            state["context"] = {}
        # A new field resets manual symbol selection; typing in it does not.
        state["purpose"] = None
        GLib.timeout_add(60, apply_context)
    tracker = AtspiStateTracker()
    tracker.connect("text-entry-activated", focus_changed)

    class ActionButton(ButtonController):
        def release(self, view, button, event_type):
            action = state["action"]
            if action == "done":
                self.keyboard.set_visible(False)
            else:
                # Tab/Shift-Tab preserve native focus order; Enter retains the
                # application's own submit/search/newline behavior.
                changer = self.keyboard.get_text_changer()
                if action == "previous": changer.lock_mod(1)
                code = 23 if action in ("next", "previous") else 36
                changer.press_keycode(code)
                changer.release_keycode(code)
                if action == "previous": changer.unlock_mod(1)

    # Each Omat layer is a complete keyboard. Onboard normally also paints its
    # first layer behind the selected one, which leaks letters through numpad gaps.
    def update_visible_layers(keyboard):
        if keyboard.layout:
            keyboard.layout.set_visible_layers([keyboard.active_layer])
    Keyboard.update_visible_layers = update_visible_layers

    original_controllers = Keyboard._connect_button_controllers
    def connect_controllers(keyboard):
        original_controllers(keyboard)
        state["keyboard"] = keyboard
        for key in keyboard.layout.iter_global_keys():
            if key.id == "omat-action": keyboard.button_controllers[key] = ActionButton(keyboard, key)
        GLib.idle_add(apply_context)
    Keyboard._connect_button_controllers = connect_controllers

    # Optional trackpad gesture; ordinary taps and the visible arrow keys remain
    # available, so precise dragging is never required for normal editing.
    from Onboard.KeyboardWidget import KeyboardWidget
    original_long_press = KeyboardWidget._on_long_press
    original_motion = KeyboardWidget.on_input_sequence_update
    original_end = KeyboardWidget.on_input_sequence_end

    def space_label(view, key, text):
        key.labels = {0: text}
        key.configure_label(0)
        key.invalidate_label_extents()
        view.invalidate_font_sizes()
        view.keyboard.redraw([key])

    def long_press(view, sequence):
        key = sequence.active_key
        if key and key.id == "SPCE":
            sequence.cancel_key_action = True
            key.activated = True
            view._omat_cursor = (sequence, list(sequence.point), key)
            space_label(view, key, "Cursor bewegen")
        else:
            original_long_press(view, sequence)

    def motion(view, sequence):
        cursor = getattr(view, "_omat_cursor", None)
        if cursor and cursor[0].id == sequence.id:
            origin = cursor[1]
            for axis, step, negative, positive in ((0, 24, 113, 114), (1, 32, 111, 116)):
                count = int((sequence.point[axis] - origin[axis]) / step)
                if count:
                    changer = view.keyboard.get_text_changer()
                    code = positive if count > 0 else negative
                    for _ in range(min(abs(count), 20)):
                        changer.press_keycode(code)
                        changer.release_keycode(code)
                    origin[axis] += count * step
            return
        original_motion(view, sequence)

    def end(view, sequence):
        cursor = getattr(view, "_omat_cursor", None)
        if cursor and cursor[0].id == sequence.id:
            # X11 may coalesce the last motion into the release event.
            motion(view, sequence)
            space_label(view, cursor[2], " ")
            view._omat_cursor = None
        original_end(view, sequence)

    KeyboardWidget._on_long_press = long_press
    KeyboardWidget.on_input_sequence_update = motion
    KeyboardWidget.on_input_sequence_end = end

    # A private pipe from Electron. Nonblocking reads keep touch/AT-SPI responsive.
    def receive(_fd, condition):
        if condition & (GLib.IO_HUP | GLib.IO_ERR): return False
        try: chunk = os.read(sys.stdin.fileno(), 4096)
        except BlockingIOError: return True
        if not chunk: return False
        state["buffer"] += chunk
        if len(state["buffer"]) > 16384:
            state["buffer"] = b""
            return True
        while b"\n" in state["buffer"]:
            line, state["buffer"] = state["buffer"].split(b"\n", 1)
            try:
                context = json.loads(line)
                if isinstance(context, dict):
                    state["context"] = context
                    state["received"] = time.monotonic()
                    GLib.idle_add(apply_context)
            except (ValueError, UnicodeError): pass
        return True
    try:
        os.set_blocking(sys.stdin.fileno(), False)
        GLib.io_add_watch(sys.stdin.fileno(), GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, receive)
    except (OSError, ValueError): pass  # Standalone diagnostic launch has no pipe.
