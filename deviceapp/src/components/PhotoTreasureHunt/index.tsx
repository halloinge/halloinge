import { useDeviceText } from "@/components/DeviceAddress/context";
import { useEffect, useMemo, useState } from "react";
import { IconCamera } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  AccessibleButton,
  ActionGroup,
  PatientScreen,
  ScreenState,
} from "@/components/DeviceUI";
import { updateDevicePhotoHunt } from "@/lib/devicePairing";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { useVideoCall } from "../VideoCall";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { PHOTO_HUNT_TASKS, photoHuntTask, type PhotoHuntTaskId } from "./tasks";
import styles from "./photoTreasureHunt.module.scss";

type HuntPhase = "loading" | "searching" | "showing" | "waiting" | "success";

type PhotoTreasureHuntProps = {
  liveTaskId?: PhotoHuntTaskId | null;
  onClose: () => void;
};

function dailySoloTask(): PhotoHuntTaskId {
  const now = new Date();
  const dayNumber = Math.floor(
    new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() /
      86_400_000,
  );
  return PHOTO_HUNT_TASKS[Math.abs(dayNumber) % PHOTO_HUNT_TASKS.length].id;
}

export default function PhotoTreasureHunt({
  liveTaskId,
  onClose,
}: PhotoTreasureHuntProps) {
  const t = useDeviceText();
  const { data: deviceSettings, isLoading: settingsLoading } =
    useGetDeviceSettingsQuery();
  const { photoHuntMessage, sendPhotoHuntMessage } = useVideoCall();
  const [taskId, setTaskId] = useState<PhotoHuntTaskId | null>(
    liveTaskId || null,
  );
  const [phase, setPhase] = useState<HuntPhase>(
    liveTaskId ? "searching" : "loading",
  );
  const [isAssigned, setIsAssigned] = useState(false);
  const isLive = Boolean(liveTaskId);

  useEffect(() => {
    if (liveTaskId) {
      setTaskId(liveTaskId);
      setPhase("searching");
      return;
    }

    if (phase !== "loading") return;
    if (settingsLoading) return;
    const assignment = deviceSettings?.photoHunt;
    if (
      assignment &&
      (assignment.status === "ready" || assignment.status === "active")
    ) {
      setTaskId(assignment.taskId);
      setIsAssigned(true);
      setPhase("searching");
      void updateDevicePhotoHunt(assignment.taskId, "active").catch(
        () => undefined,
      );
      return;
    }
    setTaskId(dailySoloTask());
    setPhase("searching");
  }, [deviceSettings, liveTaskId, phase, settingsLoading]);

  useEffect(() => {
    if (isLive && photoHuntMessage?.type === "photo-hunt.next") {
      setTaskId(photoHuntMessage.taskId);
      setPhase("searching");
    }
  }, [isLive, photoHuntMessage]);

  const task = useMemo(() => (taskId ? photoHuntTask(taskId) : null), [taskId]);

  const found = () => {
    if (!taskId) return;
    if (isLive) {
      sendPhotoHuntMessage({ type: "photo-hunt.found", taskId });
      setPhase("showing");
      return;
    }
    if (isAssigned) {
      void updateDevicePhotoHunt(taskId, "completed").catch(() => undefined);
    }
    setPhase("success");
  };

  const finishTogether = () => {
    if (!taskId) return;
    sendPhotoHuntMessage({ type: "photo-hunt.complete", taskId });
    setPhase("waiting");
  };

  const leaveLiveHunt = () => {
    sendPhotoHuntMessage({ type: "photo-hunt.stop" });
    onClose();
  };

  useRegisterActiveAppControls({
    id: "photo_hunt",
    label: "Foto-Schatzsuche",
    actions:
      phase === "searching"
        ? [
            {
              id: "mark_found",
              description:
                "Bestätigt, dass der gesuchte Gegenstand gefunden wurde.",
              execute: () => {
                found();
                return {
                  message: "Der Gegenstand wurde als gefunden markiert.",
                };
              },
            },
          ]
        : phase === "showing"
          ? [
              {
                id: "complete",
                description:
                  "Bestätigt, dass der Fund gemeinsam angesehen wurde.",
                execute: () => {
                  finishTogether();
                  return {
                    message: "Der gemeinsame Fund wurde bestätigt.",
                  };
                },
              },
            ]
          : phase === "success"
            ? [
                {
                  id: "close",
                  description: "Schließt die abgeschlossene Foto-Schatzsuche.",
                  execute: () => {
                    onClose();
                    return {
                      message: "Die Foto-Schatzsuche wird geschlossen.",
                    };
                  },
                },
              ]
            : [],
    getState: () => ({
      phase,
      mode: isLive ? "gemeinsam" : "allein",
      task: task?.prompt || null,
      taskId,
      assignedByCompanion: isAssigned,
    }),
  });

  if (phase === "loading" || !task) {
    return (
      <PatientScreen
        ariaLabel="Foto-Schatzsuche"
        centered
        contentClassName={styles.stateContent}
        onReturn={isLive ? leaveLiveHunt : onClose}
      >
        <ScreenState kind="loading" title={t("Deine Aufgabe wird vorbereitet …")} />
      </PatientScreen>
    );
  }

  if (phase === "success") {
    return (
      <PatientScreen
        ariaLabel="Foto-Schatzsuche abgeschlossen"
        centered
        contentClassName={styles.stateContent}
        onReturn={onClose}
      >
        <ScreenState
          kind="success"
          title="Wunderbar gefunden."
          description={
            isLive
              ? "Schön, dass ihr gemeinsam gesucht habt."
              : "Jeder Fund erzählt eine kleine Geschichte."
          }
          headingLevel={1}
          action={
            <AccessibleButton type="button" intent="primary" onClick={onClose}>
              Zurück zum Hauptmenü
            </AccessibleButton>
          }
        />
      </PatientScreen>
    );
  }

  if (phase === "showing") {
    return (
      <PatientScreen
        ariaLabel="Fund zeigen"
        centered
        contentClassName={styles.stateContent}
        onReturn={leaveLiveHunt}
      >
        <ScreenState
          kind="info"
          icon={<AppIcon icon={IconCamera} />}
          title={t("Zeig deinen Fund jetzt in die Kamera.")}
          description={t("Du kannst deinen Fund in Ruhe zeigen.")}
          headingLevel={1}
          action={
            <AccessibleButton
              type="button"
              intent="confirm"
              onClick={finishTogether}
            >
              Wir haben es gefunden
            </AccessibleButton>
          }
        />
      </PatientScreen>
    );
  }

  if (phase === "waiting") {
    return (
      <PatientScreen
        ariaLabel="Auf nächste Aufgabe warten"
        centered
        contentClassName={styles.stateContent}
        onReturn={leaveLiveHunt}
      >
        <ScreenState
          kind="loading"
          title="Die nächste Aufgabe kommt gleich."
          description={t("Dein Gesprächspartner wählt sie für euch aus.")}
          headingLevel={1}
        />
      </PatientScreen>
    );
  }

  return (
    <PatientScreen
      ariaLabel="Foto-Schatzsuche"
      contentClassName={styles.game}
      onReturn={isLive ? leaveLiveHunt : onClose}
    >
      <div className={styles.promptImageFrame}>
        <img
          src={task.image}
          alt={task.imageAlt}
          className={styles.promptImage}
        />
      </div>
      <section className={styles.promptCopy} aria-labelledby="hunt-prompt">
        <h1 id="hunt-prompt">{t(task.prompt)}</h1>
      </section>
      <ActionGroup className={styles.actionGroup}>
        <AccessibleButton type="button" intent="confirm" onClick={found}>
          Ich habe etwas gefunden
        </AccessibleButton>
      </ActionGroup>
    </PatientScreen>
  );
}
