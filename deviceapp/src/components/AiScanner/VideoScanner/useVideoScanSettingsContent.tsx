import React, { Dispatch, ReactNode, SetStateAction, useEffect } from "react";
import type { VoiceChatController } from "../../Wrapper/GlobalProvider";
import { MediaDebugPanels, VideoScanImageAnalysisSettingsContent } from "./lazySettings";
import type AnalysisControls from "./AnalysisControls";

type VoiceChatControllerPatch = Pick<
  VoiceChatController,
  "contextHint" | "autoStartSignal" | "onConclusion" | "onSessionStateChange"
>;

type Props = {
  analysisControlsProps: React.ComponentProps<typeof AnalysisControls>;
  mediaDebugPanelsProps: React.ComponentProps<typeof MediaDebugPanels>;
  cameraDebugPanelsProps: React.ComponentProps<typeof MediaDebugPanels>;
  setSettingsImageAnalysisContent: Dispatch<
    SetStateAction<ReactNode | undefined>
  >;
  setSettingsCameraContent: Dispatch<SetStateAction<ReactNode | undefined>>;
  deepAiResult: any;
  setSettingsDeepAiResult: Dispatch<SetStateAction<any | null | undefined>>;
  setVoiceChatController: Dispatch<SetStateAction<VoiceChatController>>;
  voiceChatController: VoiceChatControllerPatch;
};

export default function useVideoScanSettingsContent({
  analysisControlsProps,
  mediaDebugPanelsProps,
  cameraDebugPanelsProps,
  setSettingsImageAnalysisContent,
  setSettingsCameraContent,
  deepAiResult,
  setSettingsDeepAiResult,
  setVoiceChatController,
  voiceChatController,
}: Props) {
  useEffect(() => {
    setSettingsImageAnalysisContent(
      <VideoScanImageAnalysisSettingsContent
        analysisControlsProps={analysisControlsProps}
        mediaDebugPanelsProps={mediaDebugPanelsProps}
      />,
    );
  }, [
    analysisControlsProps,
    mediaDebugPanelsProps,
    setSettingsImageAnalysisContent,
  ]);

  useEffect(
    () => () => {
      setSettingsImageAnalysisContent(undefined);
    },
    [setSettingsImageAnalysisContent],
  );

  useEffect(() => {
    setSettingsCameraContent(<MediaDebugPanels {...cameraDebugPanelsProps} />);
  }, [cameraDebugPanelsProps, setSettingsCameraContent]);

  useEffect(
    () => () => {
      setSettingsCameraContent(undefined);
    },
    [setSettingsCameraContent],
  );

  useEffect(() => {
    setSettingsDeepAiResult(deepAiResult ?? null);
  }, [deepAiResult, setSettingsDeepAiResult]);

  useEffect(
    () => () => {
      setSettingsDeepAiResult(undefined);
    },
    [setSettingsDeepAiResult],
  );

  useEffect(() => {
    setVoiceChatController((current) => ({
      ...current,
      purpose: "medication",
      contextHint: voiceChatController.contextHint,
      autoStartSignal: voiceChatController.autoStartSignal,
      onConclusion: voiceChatController.onConclusion,
      onSessionStateChange: voiceChatController.onSessionStateChange,
    }));
  }, [
    setVoiceChatController,
    voiceChatController.autoStartSignal,
    voiceChatController.contextHint,
    voiceChatController.onConclusion,
    voiceChatController.onSessionStateChange,
  ]);

  useEffect(
    () => () => {
      setVoiceChatController((current) => ({
        ...current,
        contextHint: undefined,
        autoStartSignal: 0,
        onConclusion: undefined,
        onSessionStateChange: undefined,
      }));
    },
    [setVoiceChatController],
  );
}
