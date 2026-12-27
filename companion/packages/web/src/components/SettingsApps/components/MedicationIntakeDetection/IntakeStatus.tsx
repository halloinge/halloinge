import React from "react";
import { Tag } from "ui";
import { cameraIntakeStatus, feedbackIntakeStatus, type IntakeRecord } from "./intakeReportModel";
import styles from "./intakeTests.module.scss";

export default function IntakeStatus({ entry }: { entry: IntakeRecord }) {
  const camera = cameraIntakeStatus(entry);
  const feedback = feedbackIntakeStatus(entry);
  return <div className={styles.statusBadges}>
    {entry.triggerSource === "puck" && <Tag type="gray">Puck.js{entry.trigger ? ` · ${entry.trigger.kind === "button" ? "Taste" : "Bewegung"}` : ""}</Tag>}
    <Tag type={camera.kind}>{camera.label}</Tag>
    {feedback && <Tag type={feedback.kind}>{feedback.label}</Tag>}
  </div>;
}
