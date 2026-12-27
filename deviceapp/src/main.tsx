import { createRoot } from "react-dom/client";
import { DeviceFieldEditor } from "./components/DeviceUI/DeviceFieldEditor";
import App from "./App";
import { initializeKeyboardMode } from "./lib/keyboardMode";
import "./tailwind.css";
import "./scss/global.scss";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("The application root element is missing.");
}

void initializeKeyboardMode().catch((error) =>
  console.error("Tastaturauswahl konnte nicht geladen werden", error),
);

createRoot(rootElement).render(
  <>
    <App />
    <DeviceFieldEditor />
  </>,
);
