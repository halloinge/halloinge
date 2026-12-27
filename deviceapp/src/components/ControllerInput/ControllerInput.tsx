import { useControllerNavigation } from "@/lib/deviceKeyboard";
import { useEffect, useMemo } from "react";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  configuredControllerSettings,
  controllerControlForKeyValues,
  controllerControlsForGamepadState,
  DEVICE_CONTROLLER_INPUT_EVENT,
  isDeviceControllerControl,
  type DeviceControllerControl,
  type DeviceControllerInputDetail,
  type DeviceControllerInputSource,
  shortcutForControllerAction,
} from "@/lib/controllerInput";

export default function ControllerInput() {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const controller = useMemo(
    () => configuredControllerSettings(deviceSettings?.controller),
    [deviceSettings?.controller],
  );

  useControllerNavigation(controller.enabled);

  useEffect(() => {
    const nativeController = window.avatarmedikiShell?.controller;
    void nativeController?.setEnabled(controller.enabled).catch(() => undefined);
    if (!controller.enabled) return;

    const lastDispatch = new Map<
      DeviceControllerControl,
      { at: number; source: DeviceControllerInputSource }
    >();

    const dispatchControl = (
      control: DeviceControllerControl,
      source: DeviceControllerInputSource,
    ) => {
      const now = performance.now();
      const previousDispatch = lastDispatch.get(control);
      if (
        previousDispatch !== undefined &&
        previousDispatch.source !== source &&
        previousDispatch.at + 40 > now
      ) {
        return;
      }
      lastDispatch.set(control, { at: now, source });

      const action = controller.bindings[control];
      const inputDetail: DeviceControllerInputDetail = {
        control,
        action,
        source,
        timestamp: Date.now(),
      };
      window.dispatchEvent(
        new CustomEvent<DeviceControllerInputDetail>(
          DEVICE_CONTROLLER_INPUT_EVENT,
          { detail: inputDetail },
        ),
      );

      const shortcut = shortcutForControllerAction(action);
      if (!shortcut) return;

      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          ...shortcut,
          bubbles: true,
          cancelable: true,
        }),
      );
    };

    const handleControllerKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !event.isTrusted) return;

      const control = controllerControlForKeyValues(event.code, event.key);
      if (!control) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      dispatchControl(control, "keyboard");
    };

    const removeNativeControlListener = nativeController?.onControl((input) => {
      if (!input || !isDeviceControllerControl(input.control)) return;
      dispatchControl(input.control, "native");
    });

    const activeControlsByGamepad = new Map<
      number,
      Set<DeviceControllerControl>
    >();
    let animationFrame: number | null = null;

    const pollGamepads = () => {
      const connectedGamepads = navigator.getGamepads?.() || [];
      const connectedIndices = new Set<number>();

      for (const gamepad of connectedGamepads) {
        if (!gamepad) continue;

        connectedIndices.add(gamepad.index);
        const previousControls =
          activeControlsByGamepad.get(gamepad.index) ||
          new Set<DeviceControllerControl>();
        const activeControls = new Set(
          controllerControlsForGamepadState(gamepad.buttons, gamepad.axes),
        );

        for (const control of activeControls) {
          if (!previousControls.has(control)) dispatchControl(control, "gamepad");
        }
        activeControlsByGamepad.set(gamepad.index, activeControls);
      }

      for (const index of activeControlsByGamepad.keys()) {
        if (!connectedIndices.has(index)) activeControlsByGamepad.delete(index);
      }

      animationFrame = window.requestAnimationFrame(pollGamepads);
    };

    window.addEventListener("keydown", handleControllerKey, true);
    if (typeof navigator.getGamepads === "function") {
      animationFrame = window.requestAnimationFrame(pollGamepads);
    }

    return () => {
      window.removeEventListener("keydown", handleControllerKey, true);
      removeNativeControlListener?.();
      if (animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame);
      }
    };
  }, [controller]);

  return null;
}
