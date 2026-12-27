import React from "react";
import AppSettingsPanel from "../../AppSettingsPanel";
import BrightnessSettings from "../BrightnessSettings";
import CameraSettings from "../CameraSettings";

export default function DisplaySettings({ patient }: { patient: any }) {
  return (
    <AppSettingsPanel title="Bildschirm & Kamera">
      <BrightnessSettings patient={patient} embedded />
      <CameraSettings patient={patient} embedded />
    </AppSettingsPanel>
  );
}
