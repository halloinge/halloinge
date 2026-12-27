import { lazy } from "react";
import { IconTable } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "sudoku",
  icon: IconTable,
  iconClassName: styles.sudokuIcon,
  Screen: lazy(() => import("@/components/Sudoku")),
} satisfies DeviceAppModule;
