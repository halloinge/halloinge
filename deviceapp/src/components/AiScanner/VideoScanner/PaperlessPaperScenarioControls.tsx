import React, { useState } from "react";
import { AppIcon, Button } from "@/components/DeviceUI";
import {
  IconAlertTriangle,
  IconCheckbox,
  IconLoader2,
  IconPhoto,
} from "@tabler/icons-react";
import styles from "./paperlessPaperScenarioControls.module.scss";

type UploadState = {
  status: "idle" | "uploading" | "success" | "error";
  message?: string;
};

type UploadButtonProps = {
  number: string;
  label: string;
  status: UploadState["status"];
  onClick: () => void;
};

function UploadButton({ number, label, status, onClick }: UploadButtonProps) {
  const icon =
    status === "uploading"
      ? IconLoader2
      : status === "success"
      ? IconCheckbox
      : status === "error"
      ? IconAlertTriangle
      : IconPhoto;

  return (
    <Button onClick={onClick} disabled={status === "uploading"}>
      <span className={styles.buttonInner}>
        <span className={styles.buttonNumber}>{number}</span>
        <span className={styles.buttonLabel}>{label}</span>
        <span
          className={`${styles.buttonIcon} ${
            status === "uploading" ? styles.isSpinning : ""
          }`}
        >
          <AppIcon icon={icon} />
        </span>
      </span>
    </Button>
  );
}

export default function PaperlessPaperScenarioControls() {
  const [uploadStates, setUploadStates] = useState<
    Record<"1" | "2" | "3", UploadState>
  >({
    "1": { status: "idle" },
    "2": { status: "idle" },
    "3": { status: "idle" },
  });

  const uploadImage = async (image: "1" | "2" | "3") => {
    setUploadStates((current) => ({
      ...current,
      [image]: { status: "uploading", message: "Upload läuft..." },
    }));

    try {
      const response = await fetch("/api/paperlesspaper/upload-device-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ image }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.details || result?.error || "Upload fehlgeschlagen",
        );
      }

      setUploadStates((current) => ({
        ...current,
        [image]: {
          status: "success",
          message: `${
            result?.label || `Bild ${image}`
          } erfolgreich hochgeladen.`,
        },
      }));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Upload fehlgeschlagen.";

      setUploadStates((current) => ({
        ...current,
        [image]: {
          status: "error",
          message,
        },
      }));
    }
  };

  return (
    <div className={styles.section}>
      <div className={styles.buttons}>
        <UploadButton
          number="1"
          label="Calendar Info hochladen"
          status={uploadStates["1"].status}
          onClick={() => {
            void uploadImage("1");
          }}
        />
        <UploadButton
          number="2"
          label="Intake Info hochladen"
          status={uploadStates["2"].status}
          onClick={() => {
            void uploadImage("2");
          }}
        />
        <UploadButton
          number="3"
          label="Intake Reminder hochladen"
          status={uploadStates["3"].status}
          onClick={() => {
            void uploadImage("3");
          }}
        />
      </div>

      <div className={styles.statusList}>
        <p
          className={`${styles.statusMessage} ${
            uploadStates["1"].status === "error" ? styles.isError : ""
          }`}
        >
          {uploadStates["1"].message || "Bild 1 noch nicht hochgeladen."}
        </p>
        <p
          className={`${styles.statusMessage} ${
            uploadStates["2"].status === "error" ? styles.isError : ""
          }`}
        >
          {uploadStates["2"].message || "Bild 2 noch nicht hochgeladen."}
        </p>
        <p
          className={`${styles.statusMessage} ${
            uploadStates["3"].status === "error" ? styles.isError : ""
          }`}
        >
          {uploadStates["3"].message || "Bild 3 noch nicht hochgeladen."}
        </p>
      </div>
    </div>
  );
}
