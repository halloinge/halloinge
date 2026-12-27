import React from "react";
import { AppIcon, Button, NativeSelect } from "@/components/DeviceUI";
import { IconBrain, IconCheck, IconCheckbox, IconLoader2 } from "@tabler/icons-react";
import Controls from "../../Controls";
import { DeepAiDetectMode } from "./videoScan.shared";

type Props = {
  autoMode: boolean;
  timer: number;
  elapsedRecordingSeconds: number;
  totalRecordingSeconds: number;
  totalRecordingFrames: number;
  aiLoading: boolean;
  aiResult: any;
  deepAiLoading: boolean;
  deepAiResult: any;
  deepAiDetect: DeepAiDetectMode;
  onToggleAutoMode: () => void;
  onToggleScan: () => void;
  onLoadDeepAi: () => void;
  onChangeDeepAiDetect: (mode: DeepAiDetectMode) => void;
};

export default function AnalysisControls({
  autoMode,
  timer,
  elapsedRecordingSeconds,
  totalRecordingSeconds,
  totalRecordingFrames,
  aiLoading,
  aiResult,
  deepAiLoading,
  deepAiResult,
  deepAiDetect,
  onToggleAutoMode,
  onToggleScan,
  onLoadDeepAi,
  onChangeDeepAiDetect,
}: Props) {
  const timeDebugLabel = `${elapsedRecordingSeconds.toFixed(
    1,
  )}s:${totalRecordingSeconds}s`;
  const frameDebugLabel = `${timer}:${totalRecordingFrames}`;

  return (
    <>
      <Controls
        title="Scan & AI Analyse"
        description={`Starte die Kameraaufnahme und KI-gestuetzte Bewegungsanalyse. time ${timeDebugLabel} frame ${frameDebugLabel}`}
      >
        <Button
          onClick={onToggleAutoMode}
          icon={autoMode ? <AppIcon icon={IconCheckbox} /> : null}
        >
          Auto Mode
        </Button>
        <Button
          icon={
            timer !== 0 ? (
              <AppIcon icon={IconLoader2} spin />
            ) : aiLoading ? (
              <AppIcon icon={IconLoader2} spin />
            ) : aiResult ? (
              <AppIcon icon={IconCheck} />
            ) : null
          }
          onClick={onToggleScan}
        >
          {timer === 0 ? "Scan starten" : "Scan beenden"}
        </Button>

        <Button
          onClick={onLoadDeepAi}
          icon={
            deepAiLoading ? (
              <AppIcon icon={IconLoader2} spin />
            ) : deepAiResult?.reason ? (
              <AppIcon icon={IconCheck} />
            ) : (
              <AppIcon icon={IconBrain} />
            )
          }
        >
          DeepAI
        </Button>

        <NativeSelect
          value={deepAiDetect}
          onChange={(e) =>
            onChangeDeepAiDetect(e.target.value as DeepAiDetectMode)
          }
        >
          <option value="intake">Prompt: Einnahme</option>
          <option value="fall">Prompt: Sturz</option>
          <option value="whatDoYouSee">Prompt: Was siehst du?</option>
        </NativeSelect>
      </Controls>
    </>
  );
}
