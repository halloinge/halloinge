import { DeferredScreen, ReturnButton } from "@/components/DeviceUI";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import { deviceAppForView } from "./registry";
import type { AppScreenProps } from "./module";

export default function BuiltinScreen(props: AppScreenProps) {
  const app = deviceAppForView(props.view);
  if (app.persistent) return null;
  const { Screen, hostBack, pageClassName, loadingTitle } = app;
  return (
    <div className={`${styles.appPage} ${pageClassName || ""}`}>
      <DeferredScreen key={app.id} onReturn={props.onReturn} loadingTitle={loadingTitle}>
        {hostBack && <ReturnButton onReturn={props.onReturn} />}
        <Screen {...props} />
      </DeferredScreen>
    </div>
  );
}
