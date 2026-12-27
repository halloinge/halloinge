import React from "react";
import AnalysisControls from "./AnalysisControls";
import MediaDebugPanels from "./MediaDebugPanels";

type Props = {
  analysisControlsProps: React.ComponentProps<typeof AnalysisControls>;
  mediaDebugPanelsProps: React.ComponentProps<typeof MediaDebugPanels>;
};

export default function VideoScanImageAnalysisSettingsContent({
  analysisControlsProps,
  mediaDebugPanelsProps,
}: Props) {
  return (
    <>
      <AnalysisControls {...analysisControlsProps} />
      <MediaDebugPanels {...mediaDebugPanelsProps} />
    </>
  );
}
