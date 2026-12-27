import { createRoot } from "react-dom/client";
import "../tailwind.css";
import "../scss/ui.scss";
import "../translation/i18n";
import DesignSystem from "./index";

createRoot(document.getElementById("root")!).render(<DesignSystem />);
