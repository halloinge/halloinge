import React from "react";
import styles from "./videoScan.module.scss";

type Props = {
  deepAiResult: any;
};

export default function VideoScanDeepAiResults({ deepAiResult }: Props) {
  return (
    <div className={styles.imageDebug}>
      {deepAiResult ? (
        <pre>{JSON.stringify(deepAiResult, null, 2)}</pre>
      ) : (
        <div className={styles.performanceNote}>
          No Deep AI results yet. Click &quot;DeepAI&quot; to analyze.
        </div>
      )}
    </div>
  );
}
