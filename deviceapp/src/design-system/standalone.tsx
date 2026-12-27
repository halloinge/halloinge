import { createRoot } from "react-dom/client";
import { DeviceFieldEditor } from "@/components/DeviceUI/DeviceFieldEditor";
import { useDeviceKeyboard } from "@/lib/deviceKeyboard";
import { initializeKeyboardMode } from "@/lib/keyboardMode";
import "../tailwind.css";
import "../scss/global.scss";
import DesignSystem from "./index";

export function Catalog() {
  useDeviceKeyboard();
  return (
    <>
      <DesignSystem />
      <DeviceFieldEditor />
    </>
  );
}

void initializeKeyboardMode();
createRoot(document.getElementById("root")!).render(<Catalog />);
