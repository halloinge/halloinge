import OpenHealthExport from "./OpenHealthExport";
import reportStyles from "./intakeTests.module.scss";
import IntakeSettings from "./IntakeSettings";
import React from "react";
import {
  Accordion,
  AccordionItem,
  Actions,
  Callout,
  Button,
  Empty,
  InlineLoading,
  Panel,
  Tag,
} from "ui";
import { appsApi } from "ducks/appsApi";
import styles from "../../styles.module.scss";

type Evidence = {
  id: string;
  capturedAt: string;
  sourceFrameIndex: number;
  relevance: number;
};

type AiUsage = {
  provider: "openai";
  model: string;
  serviceTier: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: {
    currency: "USD";
    inputUsd: number;
    cachedInputUsd: number;
    outputUsd: number;
    totalUsd: number;
    estimated: boolean;
    pricing: {
      inputPerMillionUsd: number;
      cachedInputPerMillionUsd: number;
      outputPerMillionUsd: number;
      snapshotDate: string;
      source: string;
    };
  };
};

type DetectionEvent = {
  id: string;
  runId: string;
  type: string;
  trigger: string;
  status: "confirmed" | "probable" | "uncertain" | "not_detected" | "failed";
  startedAt: string;
  endedAt: string;
  localConfidence: number | null;
  aiConfidence: number | null;
  summary: string;
  evidence: Evidence[];
  aiUsage: AiUsage | null;
  aiResult: Record<string, unknown>;
  debug: Record<string, unknown>;
  feedback: { rating: "correct" | "incorrect"; note?: string } | null;
};

const statusLabels: Record<DetectionEvent["status"], string> = {
  confirmed: "Bestätigt",
  probable: "Wahrscheinlich",
  uncertain: "Unsicher",
  not_detected: "Nicht erkannt",
  failed: "Fehlgeschlagen",
};

const triggerLabels: Record<string, string> = {
  ui_mock: "Simulierter Pillenspender",
  pill_dispenser: "Pillenspender",
  manual: "Manuell",
  scenario: "Testszenario",
};

function confidenceLabel(value: number | null) {
  return value === null ? "–" : `${Math.round(value * 100)} %`;
}

function tokenLabel(value: number) {
  return new Intl.NumberFormat("de-DE").format(value);
}

function costLabel(value: number) {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: value < 0.01 ? 6 : 4,
    maximumFractionDigits: value < 0.01 ? 6 : 4,
  }).format(value);
}

function EvidenceFrame({
  patientId,
  eventId,
  frame,
}: {
  patientId: string;
  eventId: string;
  frame: Evidence;
}) {
  const { data, isLoading, isError } =
    appsApi.useGetDetectionEvidenceFrameQuery({
      patientId,
      eventId,
      frameId: frame.id,
    });

  return (
    <figure className={styles.detectionEvidenceFrame}>
      {isLoading ? (
        <span>Bild wird geladen…</span>
      ) : isError || !data ? (
        <span>Bild nicht verfügbar</span>
      ) : (
        <img src={data} alt={`Erkennungsbild ${frame.sourceFrameIndex + 1}`} />
      )}
      <figcaption>
        Frame {frame.sourceFrameIndex + 1} · Relevanz{" "}
        {Math.round(frame.relevance * 100)} %
      </figcaption>
    </figure>
  );
}

export default function MedicationIntakeDetection({
  patient,
}: {
  patient: any;
}) {
  const patientId = patient.id;
  const eventsQuery = appsApi.useGetDetectionEventsQuery(
    { patientId, type: "medication_intake", limit: 100 },
    { pollingInterval: 15_000 }
  );
  const [updateFeedback, feedbackState] =
    appsApi.useUpdateDetectionFeedbackMutation();
  const events = (eventsQuery.data || []) as DetectionEvent[];

  return (
    <IntakeSettings key={patientId} patient={patient}>
      <section
        className={reportStyles.records}
        aria-label="Gespeicherte Erkennungsereignisse"
      >
        <h3>Gespeicherte Erkennungsereignisse</h3>
        <Actions className={reportStyles.toolbar}>
          <strong>{events.length} Ereignisse</strong>
          <Button
            kind="secondary"
            type="button"
            onClick={() => eventsQuery.refetch()}
            disabled={eventsQuery.isFetching}
          >
            Aktualisieren
          </Button>
        </Actions>

        {eventsQuery.isLoading ? (
          <InlineLoading description="Erkennungsereignisse werden geladen…" />
        ) : eventsQuery.isError ? (
          <Callout
            kind="error"
            title="Die Erkennungsereignisse konnten nicht geladen werden."
          />
        ) : events.length === 0 ? (
          <Empty title="Noch keine Einnahmen erkannt">
            Aktivieren Sie die Einnahmeerkennung und richten Sie den gewählten
            Auslöser ein: ANABOX smart unter „Medikationsplan“ oder Puck.js unter
            „Bluetooth“.
          </Empty>
        ) : (
          <div className={styles.detectionTimeline}>
            {events.map((event) => (
              <Panel as="article" key={event.id} className={styles.detectionEventCard}>
                <header>
                  <div>
                    <Tag
                      type={
                        event.status === "confirmed"
                          ? "success"
                          : event.status === "failed"
                          ? "error"
                          : "warning"
                      }
                    >
                      {statusLabels[event.status]}
                    </Tag>
                    <h3>
                      {new Date(event.startedAt).toLocaleString("de-DE", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </h3>
                  </div>
                  <small>{triggerLabels[event.trigger] || event.trigger}</small>
                </header>

                <p className={styles.detectionSummary}>{event.summary}</p>
                <dl className={styles.detectionMetrics}>
                  <div>
                    <dt>YOLO</dt>
                    <dd>{confidenceLabel(event.localConfidence)}</dd>
                  </div>
                  <div>
                    <dt>Verifikation</dt>
                    <dd>{confidenceLabel(event.aiConfidence)}</dd>
                  </div>
                  <div>
                    <dt>Dauer</dt>
                    <dd>
                      {Math.max(
                        0,
                        Math.round(
                          (new Date(event.endedAt).getTime() -
                            new Date(event.startedAt).getTime()) /
                            1000
                        )
                      )}{" "}
                      s
                    </dd>
                  </div>
                  <div>
                    <dt>Evidenz</dt>
                    <dd>{event.evidence.length} Bilder</dd>
                  </div>
                  <div>
                    <dt>OpenAI-Tokens</dt>
                    <dd>
                      {event.aiUsage
                        ? tokenLabel(event.aiUsage.totalTokens)
                        : "–"}
                    </dd>
                    {event.aiUsage ? (
                      <small>
                        {tokenLabel(event.aiUsage.inputTokens)} rein ·{" "}
                        {tokenLabel(event.aiUsage.outputTokens)} raus
                      </small>
                    ) : null}
                  </div>
                  <div>
                    <dt>API-Kosten</dt>
                    <dd>
                      {event.aiUsage
                        ? costLabel(event.aiUsage.cost.totalUsd)
                        : "–"}
                    </dd>
                    {event.aiUsage ? (
                      <small>geschätzt · {event.aiUsage.model}</small>
                    ) : null}
                  </div>
                </dl>

                {event.evidence.length ? (
                  <div className={styles.detectionEvidenceGrid}>
                    {event.evidence.map((frame) => (
                      <EvidenceFrame
                        key={frame.id}
                        patientId={patientId}
                        eventId={event.id}
                        frame={frame}
                      />
                    ))}
                  </div>
                ) : null}

                {event.status !== "failed" && <OpenHealthExport patient={patientId} event={event.id} />}
                <div className={reportStyles.feedback}>
                  <span>War dieses Ergebnis korrekt?</span>
                  <Button
                    type="button"
                    kind={
                      event.feedback?.rating === "correct"
                        ? "primary"
                        : "secondary"
                    }
                    aria-pressed={event.feedback?.rating === "correct"}
                    disabled={feedbackState.isLoading}
                    onClick={() =>
                      updateFeedback({
                        patientId,
                        eventId: event.id,
                        rating: "correct",
                      })
                    }
                  >
                    Ja
                  </Button>
                  <Button
                    type="button"
                    kind={
                      event.feedback?.rating === "incorrect"
                        ? "danger"
                        : "secondary"
                    }
                    aria-pressed={event.feedback?.rating === "incorrect"}
                    disabled={feedbackState.isLoading}
                    onClick={() =>
                      updateFeedback({
                        patientId,
                        eventId: event.id,
                        rating: "incorrect",
                      })
                    }
                  >
                    Nein
                  </Button>
                </div>

                <Accordion className={reportStyles.report} mountOnEnter>
                  <AccordionItem header="Technische Details">
                    <dl>
                      <div>
                        <dt>Event-ID</dt>
                        <dd>{event.id}</dd>
                      </div>
                      <div>
                        <dt>Run-ID</dt>
                        <dd>{event.runId}</dd>
                      </div>
                    </dl>
                    <h4>Pipeline / lokale Auswertung</h4>
                    <pre>{JSON.stringify(event.debug, null, 2)}</pre>
                    {event.aiUsage ? (
                      <>
                        <h4>Tokenverbrauch / Kostenschätzung</h4>
                        <pre>{JSON.stringify(event.aiUsage, null, 2)}</pre>
                      </>
                    ) : null}
                    <h4>Verifikation</h4>
                    <pre>{JSON.stringify(event.aiResult, null, 2)}</pre>
                  </AccordionItem>
                </Accordion>
              </Panel>
            ))}
          </div>
        )}
      </section>
    </IntakeSettings>
  );
}
