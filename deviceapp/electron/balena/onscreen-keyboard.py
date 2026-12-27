#!/usr/bin/env python3
"""Native X11 keyboard for every application in the Balena kiosk session.

Onboard owns focus tracking (AT-SPI), touch input, key synthesis and window
placement. Keep typed text out of persistent suggestion dictionaries.
"""
import gi
import subprocess
import shutil
from pathlib import Path

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk


def configure():
    Gio.Settings.new("org.gnome.desktop.interface").set_boolean("toolkit-accessibility", True)
    screen = Gdk.Screen.get_default()
    # Keep this GDK display connection open while setting XKB; otherwise bare
    # Xorg may reset the layout when setxkbmap is its last exiting client.
    subprocess.run(["setxkbmap", "-layout", "de", "-variant", "nodeadkeys"], check=True)
    width, height = screen.get_width(), screen.get_height()
    assets = Path(__file__).parent / "keyboard"
    user_data = Path(GLib.get_user_data_dir()) / "onboard"
    for folder, filename in (("themes", "Omat.colors"), ("layouts/images", "keyboard-hide.svg")):
        destination = user_data / folder / filename
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(assets / filename, destination)
    settings = {
        "": {"use-system-defaults": False, "system-theme-tracking-enabled": False, "layout": str(Path(__file__).parent / "keyboard" / "Omat.onboard"),
             "key-label-font": "DejaVu Sans",
             "theme": str(assets / "Omat.theme"), "show-status-icon": False,
             "start-minimized": True, "xembed-onboard": False},
        ".window": {"force-to-top": True, "window-decoration": False,
                    "docking-enabled": True, "docking-shrink-workarea": False},
        ".auto-show": {"enabled": True, "hide-on-key-press": False,
                       "tablet-mode-detection-enabled": False,
                       "keyboard-device-detection-enabled": False,
                       "reposition-method-docked": "none"},
        ".icon-palette": {"in-use": True},
        ".typing-assistance.word-suggestions": {"enabled": False, "auto-learn": False},
        ".lockdown": {"disable-preferences": True, "disable-quit": True},
    }
    for orientation, w, h in (
        ("landscape", max(width, height), min(width, height)),
        ("portrait", min(width, height), max(width, height)),
    ):
        settings[f".window.{orientation}"] = {
            "dock-height": min(480, max(320, int(h * 0.50))), "dock-expand": True,
        }
        settings[f".icon-palette.{orientation}"] = {
            "x": w - 184, "y": h - 88, "width": 168, "height": 72,
        }
    for suffix, values in settings.items():
        schema = Gio.Settings.new("org.onboard" + suffix)
        for key, value in values.items():
            if isinstance(value, bool):
                schema.set_boolean(key, value)
            elif isinstance(value, int):
                schema.set_int(key, value)
            else:
                schema.set_string(key, value)
    Gio.Settings.sync()


def draw_palette_label(self, cr, rect, color_scheme):
    """Label Onboard's native focus-preserving restore button in plain German.

    This small paint hook targets Debian Bookworm's Onboard 1.4.1. All native
    palette touch/focus/placement behavior is retained; no third-party code is
    copied or modified on disk.
    """
    cr.save()
    cr.set_source_rgb(0.08, 0.12, 0.18)
    cr.rectangle(rect.x, rect.y, rect.w, rect.h)
    cr.fill()
    cr.set_source_rgb(1, 1, 1)
    cr.select_font_face("DejaVu Sans")
    cr.set_font_size(min(26, rect.w / 6.0))
    x, y, width, height, _, _ = cr.text_extents("Tastatur")
    cr.move_to(rect.x + (rect.w - width) / 2 - x,
               rect.y + (rect.h - height) / 2 - y)
    cr.show_text("Tastatur")
    cr.restore()


def install_focus_aware_palette():
    """Gate every native restore-button show path on an editable text focus.

    Use the same AT-SPI tracker as Onboard's auto-show, including embedded
    applications. Recheck state while hidden keyboards retain their button:
    fields can become read-only, disabled or disappear without a new focus.
    This adapter targets Debian Bookworm's Onboard 1.4.1.
    """
    from Onboard.AtspiStateTracker import AtspiStateTracker
    from Onboard.IconPalette import IconPalette
    import Onboard.OnboardGtk as onboard_gtk
    from gi.repository import Atspi

    class FocusAwarePalette(IconPalette):
        def __init__(self, keyboard):
            self._text_target = None
            super().__init__(keyboard)
            self._focus_tracker = AtspiStateTracker()
            self._focus_tracker.connect("text-entry-activated", self._text_focus_changed)
            self._focus_check = GLib.timeout_add(200, self._check_text_focus)

        def _can_type(self):
            target = self._text_target
            try:
                return bool(target and target.is_focused(True) and target.is_editable()
                            and target.get_state_set().contains(Atspi.StateType.ENABLED)
                            and target.get_state_set().contains(Atspi.StateType.SENSITIVE))
            except Exception:
                # A closed application may invalidate its accessibility object.
                return False

        def _text_focus_changed(self, accessible):
            self._text_target = accessible
            self._check_text_focus()

        def _check_text_focus(self):
            if self.get_visible() and not self._can_type():
                self.hide()
            return True

        def show(self):
            if self._can_type():
                super().show()
            else:
                self.hide()

        def cleanup(self):
            GLib.source_remove(self._focus_check)
            self._focus_tracker.disconnect("text-entry-activated", self._text_focus_changed)
            super().cleanup()

    onboard_gtk.IconPalette = FocusAwarePalette


def keep_above_kiosk():
    # Bare Xorg has no window manager to honor the "above" hint. A newly
    # mapped/fullscreen Electron window must not cover the restore button.
    # Raising a native non-focusable window does not change the text focus.
    for window in Gtk.Window.list_toplevels():
        if window.get_visible() and window.get_mapped() and window.get_window():
            window.get_window().raise_()
    return True


if __name__ == "__main__":
    configure()
    GLib.timeout_add(500, keep_above_kiosk)
    # Cap all Onboard 1.4.1 slide/fade/reposition transitions, including the
    # explicit startup duration. Keep its native completion/focus handling.
    from Onboard.KeyboardWidget import TransitionVariable
    start_transition = TransitionVariable.start_transition

    def start_short_transition(self, target, duration):
        return start_transition(self, target, min(duration, 0.06))

    TransitionVariable.start_transition = start_short_transition
    from Onboard.IconPalette import IconPalette
    IconPalette._draw_themed_icon = draw_palette_label
    from tablet_keyboard import install
    install()
    install_focus_aware_palette()
    from Onboard.OnboardGtk import OnboardGtk
    OnboardGtk()
