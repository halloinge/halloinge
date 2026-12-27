import { CONTINUOUS_BATCH_SIZE, ContinuousIntakeObservation, usesContinuousIntake, type IntakePose } from "./continuousIntakeObservation";
import type { AddressMode } from "../../lib/deviceAddress";
import type { IntakePreviews } from "./intakePreviews";
import type { IntakeDiagnostics } from "./intakeDiagnostics";
import { parseIntakeFeedback, type ReportedIntake } from "./intakeFeedback";
import {
  intakeTiming, intakeWaitingStage, intakeResultStage, intakePresentation, isIntakeResult,
  latestIntakeDisplay, readIntakeResult, type IntakeDisplayState,
} from "./intakePresentation";
import { useEffect, useRef } from "react";
import { useAppTimeZone } from "../../lib/useAppTimeZone";
import { pairedDeviceHeaders } from "../../lib/devicePairing";
import { registerAppUpdateBlocker } from "../../lib/appUpdateBlockers";
import { buildIntakeChatContext, type IntakePlanEntry } from "./intakeChatContext";
import { getIntakeQuestion, type IntakeQuestionEvidence } from "./intakeQuestion";
import { useGlobal } from "../Wrapper/GlobalProvider";
import {
  observationPhase,
  IntakeObservationError,
  retainRecentFrames,
  type IntakeFrame,
} from "./intakeObservation";

type Occurrence = {
  triggerSource?: "anabox" | "puck";
  key: string;
  scheduledAt: string;
  names: string[];
  cupRemovedAt: string | null;
  isTest?: boolean;
  testControl?: "no_cup" | "not_detected" | "finish_recording" | "cancel";
};
type Analysis = {
  runId: string;
  completedAt: string;
  tookMedication: boolean;
  probability: number | null;
  reason: string;
  frameCount: number;
  firstFrameAt: string | null;
  lastFrameAt: string | null;
};
type Transcript = Array<{ role: "user" | "assistant"; text: string }>;
type RecordEntry = {
  key: string;
  scheduledAt?: string;
  isTest?: boolean;
  startedAt?: string;
  cupReceivedAt?: string;
  verificationStartedAt?: string;
  analysis?: Analysis;
  feedback?: { status: string; reportedIntake?: ReportedIntake; transcript?: Transcript };
  problem?: string;
};
type Session = {
  evidence: IntakeQuestionEvidence;
  occurrence: Occurrence;
  phase:
    | "waiting"
    | "recording"
    | "queued"
    | "analyzing"
    | "question"
    | "chat"
    | "done";
  dismissed?: boolean;
  hiddenPresentation?: string;
  removed?: boolean;
  announceResult?: boolean;
  feedback?: RecordEntry["feedback"];
  idleEnded?: boolean;
  frames: IntakeFrame[];
  receivedAt?: number;
  cameraStartedAt: number;
  saveAllFrames: boolean;
  generatePreviews: boolean;
  enableMediaPipe: boolean;
  mediaPipeAllFrames: boolean;
  previewsPending?: boolean;
  continuous?: ContinuousIntakeObservation;
  continuousReady?: boolean;
  posePending?: boolean;
  transcript: Transcript;
};
type Snapshot = {
  withoutAnaboxTrigger?: boolean;
  triggerSource?: "anabox" | "puck";
  puckAddress?: string | null;
  timeZone?: string;
  medicationPlan?: IntakePlanEntry[];
  enabled: boolean;
  monitoringEnabled?: boolean;
  saveAllFrames?: boolean;
  generatePreviews?: boolean;
  enableMediaPipe?: boolean;
  mediaPipeAllFrames?: boolean;
  connected: boolean;
  timeoutMinutes: number;
  entries: Occurrence[];
  records: RecordEntry[];
};
type Pending = { key: string; body: Record<string, unknown> };
const endpoint = "/api/proxy/devices/medication-intakes";

export function useMedicationIntake(options: {
  addressMode?: AddressMode;
  disabled: boolean;
  sampleIntervalMs: number;
  setCameraOwned: (owned: boolean) => void;
  ensureCamera: () => Promise<void>;
  captureFrame: (saveAllFrames: boolean) => string | null | undefined;
  canAnalyze: () => boolean;
  observePoses: (frames: IntakeFrame[]) => Promise<IntakePose[]>;
  personTracking: boolean;
  analyze: (
    frames: IntakeFrame[],
    context?: { withoutAnaboxTrigger: boolean; isTest: boolean; cupRemovedAt: string | null; saveAllFrames: boolean; generatePreviews: boolean; enableMediaPipe: boolean; mediaPipeAllFrames: boolean; shouldContinuePreviews: () => boolean; onPreviews: (previews: IntakePreviews) => void; onDiagnostics: (diagnostics: IntakeDiagnostics) => void }
  ) => Promise<Analysis>;
}) {
  const global = useGlobal();
  const { timeZone } = useAppTimeZone();
  const latest = useRef({ options, global, timeZone });
  latest.current = { options, global, timeZone };
  const patientId = global.patientId;

  useEffect(() => {
    if (!patientId || options.disabled) return;
    let disposed = false;
    let polling = false;
    let flushing = false;
    let cameraStarting = false;
    let nextCameraAttempt = 0;
    let analyzing = false;
    let observingPoses = false;
    let snapshot: Snapshot | null = null;
    let snapshotAt = 0;
    const sessions = new Map<string, Session>();
    const progress = new Map<
      string,
      { at: number; phase: string; frameCount: number }
    >();
    const outboxKey = `avatarmediki.intake-outbox.${patientId}`;
    let outbox: Pending[] = [];
    const releaseUpdateBlocker = registerAppUpdateBlocker(() =>
      !snapshot || flushing || outbox.length > 0 ||
      [...sessions.values()].some(session => session.previewsPending || (session.phase !== "done" &&
        !(session.dismissed && ["waiting", "question"].includes(session.phase))))
    );
    try {
      outbox = JSON.parse(localStorage.getItem(outboxKey) || "[]");
    } catch {
      /* empty outbox */
    }
    let activeChat: Session | null = null;
    let chatStarted = false;
    let lastTranscript = "";
    let previousTranscript: Transcript = [];
    let shown = "";
    let cameraOwned = false;
    let ownsIntakeTime = false;
    const resultStorageKey = `avatarmediki.intake-result.${patientId}`;
    let savedResult: IntakeDisplayState | null = null;
    try { savedResult = readIntakeResult(localStorage.getItem(resultStorageKey), patientId); }
    catch { /* Storage is optional; server records restore the result too. */ }
    global.setIntakeDisplay(savedResult);
    let publishedDisplay = JSON.stringify(savedResult);
    const clearIntakeNotice = () => latest.current.global.setGlobalInfo(current =>
      typeof current?.intakeOccurrence === "string" ? {} : current);
    const sessionDisplay = (session: Session, now: number): IntakeDisplayState | null => {
      if (session.removed) return null;
      const stage = session.phase === "waiting"
        ? intakeWaitingStage(session.occurrence.scheduledAt, now, snapshot?.timeoutMinutes ?? 60)
        : session.phase === "recording" && !session.frames.length ? "camera_wait"
        : session.phase === "done" ? intakeResultStage({ ...session.evidence, feedback: session.feedback })
        : session.phase;
      if (!stage) return null;
      return {
        patientId, key: session.occurrence.key, scheduledAt: session.occurrence.scheduledAt,
        isTest: session.occurrence.isTest === true, stage,
        ...(session.evidence.analysis ? { cameraResult: session.evidence.analysis.tookMedication ? "recognized" : "not_recognized" } : {}),
      };
    };
    const publishDisplay = (now: number) => {
      if (!snapshot) return;
      const candidates = [...sessions.values()].flatMap(session => {
        const state = sessionDisplay(session, now);
        return state ? [state] : [];
      });
      for (const record of snapshot.records) {
        if (record.isTest || !record.scheduledAt || (sessions.has(record.key) && !sessions.get(record.key)?.removed)) continue;
        const stage = intakeResultStage(record);
        if (stage) candidates.push({ patientId, key: record.key, scheduledAt: record.scheduledAt, isTest: false, stage,
          ...(record.analysis ? { cameraResult: record.analysis.tookMedication ? "recognized" : "not_recognized" } : {}) });
      }
      if (savedResult && (!sessions.has(savedResult.key) || sessions.get(savedResult.key)?.removed) && !candidates.some(c => c.key === savedResult!.key)) candidates.push(savedResult);
      // A new due occurrence replaces yesterday's result even if the camera is
      // unavailable or this device missed the observation window. Future doses do not.
      const newestDue = Math.max(0, ...snapshot.entries.filter(e => !e.isTest && Date.parse(e.scheduledAt) <= now).map(e => Date.parse(e.scheduledAt)),
        ...snapshot.records.filter(r => !r.isTest && r.scheduledAt && Date.parse(r.scheduledAt) <= now).map(r => Date.parse(r.scheduledAt!)),
        ...candidates.filter(c => !c.isTest && Date.parse(c.scheduledAt) <= now).map(c => Date.parse(c.scheduledAt)));
      const monitoring = snapshot.monitoringEnabled ?? snapshot.enabled;
      const display = latestIntakeDisplay(candidates.filter(c => c.isTest || (monitoring && Date.parse(c.scheduledAt) >= newestDue)), now);
      const regular = latestIntakeDisplay(candidates.filter(c => !c.isTest && monitoring && Date.parse(c.scheduledAt) >= newestDue), now);
      const result = regular && isIntakeResult(regular.stage) ? regular : null;
      if (JSON.stringify(savedResult) !== JSON.stringify(result)) {
        savedResult = result;
        try {
          if (result) localStorage.setItem(resultStorageKey, JSON.stringify(result));
          else localStorage.removeItem(resultStorageKey);
        } catch { /* Server records and the result outbox remain the source of truth. */ }
      }
      const fingerprint = JSON.stringify(display);
      if (fingerprint !== publishedDisplay) {
        publishedDisplay = fingerprint;
        latest.current.global.setIntakeDisplay(display);
      }
    };
    const persistOutbox = () => {
      try {
        localStorage.setItem(outboxKey, JSON.stringify(outbox));
      } catch {
        // Large optional JPEGs must not prevent results/transcripts surviving reloads.
        // Keep image retries in memory if the browser storage quota is exhausted.
        try { localStorage.setItem(outboxKey, JSON.stringify(outbox.filter(item => !("previews" in item.body)))); }
        catch { /* Keep retrying in memory. */ }
      }
    };
    const flush = async () => {
      if (flushing || disposed) return;
      flushing = true;
      try {
        const unavailable = new Set<string>();
        while (outbox.length && !disposed) {
          // Optional media never shares a request with a result/transcript, and
          // always yields queue priority to those smaller updates.
          const important = outbox.findIndex((item) => !("previews" in item.body));
          if (important > 0) outbox.unshift(outbox.splice(important, 1)[0]);
          const pending = outbox[0];
          if (unavailable.has(pending.key)) break;
          const response = await fetch(`${endpoint}/${pending.key}`, {
            method: "POST",
            headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify(pending.body),
            signal: AbortSignal.timeout("previews" in pending.body ? 60_000 : 15_000),
          });
          if (!response.ok) {
            // A removed calendar entry must not block another dose's transcript.
            // Retain it locally, but retry other entries during this pass.
            if (response.status === 404) {
              unavailable.add(pending.key);
              outbox.push(outbox.shift()!);
              persistOutbox();
              continue;
            }
            break;
          }
          outbox.shift();
          persistOutbox();
        }
      } catch {
        /* Retry on the next poll, preserving transcripts across reloads. */
      } finally {
        flushing = false;
      }
    };
    const save = (session: Session, body: Record<string, unknown>) => {
      // Keep evidence available before the next poll, including offline saves.
      if (body.analysis) session.evidence.analysis = body.analysis as Analysis;
      if (body.feedback) session.feedback = body.feedback as RecordEntry["feedback"];
      if (typeof body.problem === "string") session.evidence.problem = body.problem;
      // Coalesce queued updates while offline; never replace the in-flight request.
      const index = "previews" in body ? -1 : outbox.findIndex(
        (pending, i) => i > 0 && !("previews" in pending.body) && pending.key === session.occurrence.key
      );
      if (index >= 0)
        outbox[index] = {
          key: session.occurrence.key,
          body: { ...outbox[index].body, ...body },
        };
      else outbox.push({ key: session.occurrence.key, body });
      persistOutbox();
      void flush();
    };
    const ownCamera = (value: boolean) => {
      if (cameraOwned !== value) {
        cameraOwned = value;
        latest.current.options.setCameraOwned(value);
      }
    };
    const question = (session: Session, problem?: string) => {
      session.frames = [];
      session.continuous?.clear();
      session.phase = "question";
      if (problem) save(session, { problem });
    };
    const dismiss = (session: Session) => {
      session.dismissed = true;
      const g = latest.current.global;
      if (activeChat === session) {
        session.transcript = [...previousTranscript, ...g.voiceChatController.conversationHistory];
        save(session, { feedback: {
          completedAt: new Date().toISOString(), conclusion: "",
          transcript: session.transcript, status: "interrupted",
        } });
        question(session);
        activeChat = null;
        g.setVoiceChatController((current) => ({
          ...current, autoStartSignal: 0, stopRequestSignal: current.stopRequestSignal + 1,
        }));
      }
      g.setActiveIntakeTime(null);
      clearIntakeNotice();
    };
    const poll = async () => {
      if (polling || disposed) return;
      polling = true;
      try {
        const response = await fetch(endpoint, {
          headers: pairedDeviceHeaders(),
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) return;
        const data = (await response.json()) as Snapshot;
        if (disposed) return;
        snapshot = data;
        snapshotAt = Date.now();
        latest.current.global.setGlobalSettings((current) => ({
          ...current,
          intakeDetectionEnabled: data.monitoringEnabled ?? data.enabled,
          intakeWithoutAnaboxTrigger: usesContinuousIntake(data),
        }));
      } catch {
        /* A missing response is never treated as cup removal. */
      } finally {
        polling = false;
        void flush();
      }
    };
    const tick = () => {
      if (disposed || !snapshot) return;
      const now = Date.now();
      const { global: g, options: o } = latest.current;
      if (!snapshot.enabled) {
        for (const session of sessions.values()) session.continuous?.clear();
        sessions.clear();
        ownCamera(false);
        if (ownsIntakeTime) {
          g.setActiveIntakeTime(null);
          ownsIntakeTime = false;
        }
        if (activeChat) {
          g.setVoiceChatController((current) => ({
            ...current,
            stopRequestSignal: Date.now(),
          }));
          activeChat = null;
        }
        if (shown) {
          clearIntakeNotice();
          shown = "";
        }
        publishDisplay(now);
        return;
      }
      // Start new observations only from a recent, successful Memo snapshot.
      if (now - snapshotAt < 30_000)
        for (const occurrence of snapshot.entries) {
          if (
            Date.parse(occurrence.scheduledAt) > now ||
            sessions.has(occurrence.key)
          )
            continue;
          const record = outbox
            .filter((p) => p.key === occurrence.key)
            .reduce<RecordEntry>(
              (record, pending) => ({ ...record, ...pending.body }),
              snapshot.records.find((r) => r.key === occurrence.key) || {
                key: occurrence.key,
              }
            );
          // Do not turn historic, never observed doses into new patient prompts.
          // A timely observation may resume after a reload, including its feedback.
          const deadline = Date.parse(occurrence.scheduledAt) + snapshot.timeoutMinutes * 60_000;
          const startedAt = Date.parse(String(record?.startedAt || ""));
          if (!occurrence.isTest && now >= deadline &&
              (!Number.isFinite(startedAt) || startedAt >= deadline)) continue;
          const session: Session = {
            evidence: { analysis: record.analysis, problem: record.problem },
            occurrence,
            phase: "waiting",
            continuous: usesContinuousIntake(snapshot, occurrence.isTest) ? new ContinuousIntakeObservation(o.personTracking) : undefined,
            frames: [],
            cameraStartedAt: now,
            saveAllFrames: snapshot.saveAllFrames === true,
            generatePreviews: snapshot.generatePreviews === true || snapshot.enableMediaPipe === true || snapshot.saveAllFrames === true,
            enableMediaPipe: snapshot.enableMediaPipe === true,
            mediaPipeAllFrames: snapshot.mediaPipeAllFrames === true,
            transcript: record.feedback?.transcript || [],
            feedback: record.feedback,
          };
          if (session.continuous) session.occurrence = { ...occurrence, cupRemovedAt: null };
          sessions.set(occurrence.key, session);
          if (occurrence.testControl === "cancel") {
            session.phase = "done";
            session.removed = true;
            continue;
          }
          if (
            record?.feedback?.status === "completed" ||
            record?.analysis?.tookMedication
          )
            session.phase = "done";
          else if (record?.analysis || record?.problem) question(session);
          else if (record?.verificationStartedAt) {
            // Another device may still be finishing the reserved run. Never
            // persist an error over its result or reserve a second run.
            session.evidence.problem = "interrupted";
            question(session);
          }
          else if (!session.continuous && record?.cupReceivedAt) question(session, "interrupted");
          else if (!session.continuous && occurrence.cupRemovedAt) question(session, "interrupted");
          else save(session, { startedAt: new Date(now).toISOString() });
        }
      for (const session of sessions.values()) {
        const occurrence = snapshot.entries.find(
          (e) => e.key === session.occurrence.key
        );
        if (occurrence) session.occurrence = session.continuous ? { ...occurrence, cupRemovedAt: null } : occurrence;
        const stored = snapshot.records.find(record => record.key === session.occurrence.key);
        if (session.continuous && session.phase === "question" && !session.evidence.analysis && stored?.analysis) {
          session.evidence = { analysis: stored.analysis, problem: stored.problem };
          if (stored.analysis.tookMedication) { session.phase = "done"; session.announceResult = true; }
        }
        const modeChanged = usesContinuousIntake(snapshot, session.occurrence.isTest) !== Boolean(session.continuous);
        const restartObservation = modeChanged && ["waiting", "recording", "queued"].includes(session.phase);
        const removed = now - snapshotAt < 30_000 &&
          !session.occurrence.isTest &&
          ((snapshot.monitoringEnabled ?? snapshot.enabled) === false ||
            modeChanged ||
            (snapshot.triggerSource || "anabox") !== (session.occurrence.triggerSource || "anabox") ||
            (snapshot.connected && !occurrence));
        if (removed || (occurrence?.isTest && occurrence.testControl === "cancel")) {
          session.frames = [];
          session.continuous?.clear();
          session.phase = "done";
          session.removed = true;
          if (restartObservation) sessions.delete(session.occurrence.key);
          if (activeChat === session) {
            g.setVoiceChatController((current) => ({
              ...current,
              stopRequestSignal: Date.now(),
            }));
            activeChat = null;
          }
          continue;
        }
        if (
          occurrence?.isTest &&
          ["waiting", "recording", "queued"].includes(session.phase)
        ) {
          if (occurrence.testControl === "finish_recording" && session.phase === "recording")
            session.phase = "queued";
          if (occurrence.testControl === "no_cup") question(session, "no_cup");
          if (occurrence.testControl === "not_detected") {
            save(session, {
              analysis: {
                runId: `test-${occurrence.key}`,
                completedAt: new Date(now).toISOString(),
                tookMedication: false,
                probability: null,
                reason:
                  "Simuliertes negatives Testergebnis – keine KI-Auswertung",
                frameCount: 0,
                firstFrameAt: null,
                lastFrameAt: null,
              },
            });
            question(session);
          }
        }
        if (session.continuous) {
          if (session.phase === "waiting" && now >= Date.parse(session.occurrence.scheduledAt) + snapshot.timeoutMinutes * 60_000)
            session.phase = "queued";
          // ANABOX signals never shorten the configured observation period.
          continue;
        }
        if (session.phase === "waiting") {
          session.frames = retainRecentFrames(session.frames, now);
          if (occurrence?.cupRemovedAt) {
            session.phase = "recording";
            session.receivedAt = now;
            save(session, { cupReceivedAt: new Date(now).toISOString() });
          } else if (
            observationPhase({
              now,
              scheduledAt: Date.parse(session.occurrence.scheduledAt),
              timeoutMinutes: snapshot.timeoutMinutes,
            }) === "question"
          ) {
            question(session, "no_cup");
          }
        }
        if (
          session.phase === "recording" &&
          observationPhase({
            now,
            scheduledAt: Date.parse(session.occurrence.scheduledAt),
            timeoutMinutes: snapshot.timeoutMinutes,
            receivedAt: session.receivedAt,
          }) === "queued"
        )
          session.phase = "queued";
      }
      const capturing = [...sessions.values()].filter(
        (s) => s.phase === "waiting" || s.phase === "recording"
      );
      ownCamera(capturing.length > 0);
      if (capturing.length && !cameraStarting && now >= nextCameraAttempt) {
        cameraStarting = true;
        nextCameraAttempt = now + 5_000;
        void o.ensureCamera().finally(() => {
          cameraStarting = false;
        });
      }
      const image = capturing.some(session => !session.continuous || session.continuous.wantsFrame(now)) ? o.captureFrame(capturing.some(session => session.saveAllFrames)) : null;
      for (const session of capturing) {
        if (image) {
          const frame = { image, capturedAt: new Date(now).toISOString() };
          if (session.continuous) session.continuous.capture(frame);
          else session.frames.push(frame);
        }
        // Keep only the rolling prebuffer until the actual removal signal.
        if (session.phase === "waiting")
          session.frames = retainRecentFrames(session.frames, now);
      }
      if (!observingPoses) {
        const observing = [...sessions.values()].find(session => session.continuous &&
          (session.phase === "waiting" || session.phase === "queued") &&
          (session.continuous.pendingCount >= CONTINUOUS_BATCH_SIZE || (session.phase === "queued" && session.continuous.pendingCount > 0)));
        if (observing?.continuous) {
          const collector = observing.continuous;
          const batch = collector.takeBatch(observing.phase === "queued");
          if (batch.length) {
            observingPoses = true;
            observing.posePending = true;
            void o.observePoses(batch).then(poses => collector.accept(batch, poses))
              .catch(() => collector.accept(batch, batch.map(() => ({ error: "YOLO unavailable" }))))
              .finally(() => { observingPoses = false; observing.posePending = false; });
          }
        }
      }
      for (const session of sessions.values()) {
        if (session.phase === "queued" && session.continuous && !session.continuousReady &&
            !session.posePending && !session.continuous.pendingCount) {
          session.frames = session.continuous.finish();
          session.continuousReady = true;
        }
      }
      const queued = [...sessions.values()].find(s => s.phase === "queued" && (!s.continuous || s.continuousReady));
      if (queued && !analyzing && o.canAnalyze()) {
        analyzing = true;
        queued.phase = "analyzing";
        queued.previewsPending = queued.generatePreviews;
        const frames = queued.frames;
        queued.frames = [];
        const verify = async () => {
          if (queued.continuous) {
            const response = await fetch(`${endpoint}/${queued.occurrence.key}`, {
              method: "POST", headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({ verificationStartedAt: new Date().toISOString() }),
              signal: AbortSignal.timeout(15_000),
            });
            if (!response.ok) {
              queued.previewsPending = false;
              queued.evidence.problem = "interrupted";
              question(queued);
              return null;
            }
          }
          if (disposed || queued.removed) throw new Error("Observation cancelled");
          return o.analyze(frames, {
            withoutAnaboxTrigger: Boolean(queued.continuous),
            isTest: queued.occurrence.isTest === true,
            saveAllFrames: queued.saveAllFrames,
            generatePreviews: queued.generatePreviews,
            enableMediaPipe: queued.enableMediaPipe,
            mediaPipeAllFrames: queued.mediaPipeAllFrames,
            shouldContinuePreviews: () => !disposed && queued.occurrence.testControl !== "cancel",
            onPreviews: (previews) => {
              queued.previewsPending = false;
              // Preview work may finish after a positive result has completed the session.
              if (!disposed && queued.occurrence.testControl !== "cancel") save(queued, { previews });
            },
            cupRemovedAt: queued.continuous ? null : queued.occurrence.cupRemovedAt,
            onDiagnostics: (diagnostics) => {
              if (!disposed && queued.phase !== "done") save(queued, { diagnostics });
            },
          });
        };
        void verify().then((analysis) => {
            if (!analysis || disposed || queued.phase === "done") return;
            save(queued, { analysis });
            if (analysis.tookMedication) { queued.phase = "done"; queued.announceResult = true; }
            else question(queued);
          })
          .catch((error: unknown) => {
            if (!disposed && queued.phase !== "done")
              question(
                queued,
                error instanceof IntakeObservationError ? error.problem :
                  frames.length ? "analysis_failed" : "camera_unavailable"
              );
          })
          .finally(() => {
            analyzing = false;
          });
      }
      for (const session of sessions.values()) {
        if (
          !session.occurrence.isTest ||
          session.occurrence.testControl === "cancel"
        )
          continue;
        const previous = progress.get(session.occurrence.key);
        if (
          !previous ||
          previous.phase !== session.phase ||
          now - previous.at >= 2_000
        ) {
          const frameCount = Math.max(
            previous?.frameCount || 0,
            session.frames.length
          );
          if (previous?.phase === "done" && session.phase === "done") continue;
          progress.set(session.occurrence.key, {
            at: now,
            phase: session.phase,
            frameCount,
          });
          save(session, { progress: { phase: session.phase, frameCount } });
        }
      }
      publishDisplay(now);
      const waiting = [...sessions.values()].find((s) => s.phase === "waiting" && !s.dismissed);
      const pendingQuestion = [...sessions.values()].find((s) => s.phase === "question" && !s.dismissed);
      const processing = [...sessions.values()].find(s => !s.removed && ["recording", "queued", "analyzing"].includes(s.phase));
      const completed = [...sessions.values()].filter(s => !s.removed && s.phase === "done" && s.announceResult &&
        ![...sessions.values()].some(other => !other.removed && Boolean(other.occurrence.isTest) === Boolean(s.occurrence.isTest) &&
          Date.parse(other.occurrence.scheduledAt) > Date.parse(s.occurrence.scheduledAt)))
        .sort((a, b) => Date.parse(b.occurrence.scheduledAt) - Date.parse(a.occurrence.scheduledAt))[0];
      const noticeSession = activeChat || pendingQuestion || processing || waiting || completed;
      const noticeState = noticeSession ? sessionDisplay(noticeSession, now) : null;
      const display = noticeState ? `${noticeState.stage}:${noticeState.key}:${snapshot.timeoutMinutes}` : "";
      const hidden = noticeSession?.hiddenPresentation === display;
      const otherNotice = Boolean(g.globalInfo?.status &&
        !["empty", "idle", "not-listening", "scene"].includes(g.globalInfo.status) &&
        typeof g.globalInfo.intakeOccurrence !== "string");
      // Only the audible reminder owns the legacy alarm flag. Closing the quiet
      // introduction must not accidentally leave a full-screen alarm visible.
      const alarmTime = !activeChat && !otherNotice && noticeState?.stage === "alarm" && !hidden
        ? Date.parse(noticeState.scheduledAt) : null;
      if (alarmTime !== null || ownsIntakeTime) g.setActiveIntakeTime(alarmTime);
      ownsIntakeTime = alarmTime !== null;
      if (!activeChat && !otherNotice && (shown !== display ||
          (display && !hidden && g.globalInfo?.intakeOccurrence !== display))) {
        shown = display;
        if (hidden || !noticeState || !noticeSession) clearIntakeNotice();
        else if (noticeState.stage !== "question") {
          const copy = intakePresentation(noticeState, latest.current.timeZone);
          const audible = noticeState.stage === "alarm";
          const timing = intakeTiming(noticeState.scheduledAt, snapshot.timeoutMinutes);
          g.setGlobalInfo({
            status: audible ? "warning" : copy.kind === "loading" ? "analyzing" : copy.kind,
            title: copy.title,
            intakePresentation: noticeState.stage === "observing" ? "home" : "overlay",
            ...(audible ? { sound: "alarmclock.mp3", soundProfile: "staged-intake" as const,
              intakeSoundWindow: { startsAt: timing.soundAt, endsAt: timing.questionAt } } : {}),
            onDismiss: () => {
              noticeSession.hiddenPresentation = display;
              // Silencing this stage must not suppress the question at 100%.
              clearIntakeNotice();
            },
            intakeOccurrence: display,
          });
        }
        else if (pendingQuestion)
          g.setGlobalInfo({
            status: "question",
            title: pendingQuestion.idleEnded
              ? "Rückfrage fortsetzen?"
              : pendingQuestion.occurrence.isTest
              ? "Test: Hast du deine Medikamente genommen?"
              : getIntakeQuestion(pendingQuestion.occurrence, pendingQuestion.evidence, new Date(), "informal").openingQuestion,
            intakeOccurrence: display,
            onDismiss: () => dismiss(pendingQuestion),
            actionLabel: "Beantworten",
            onAction: () => {
              if (pendingQuestion.phase !== "question") return;
              pendingQuestion.idleEnded = false;
              pendingQuestion.phase = "chat";
              activeChat = pendingQuestion;
              chatStarted = false;
              lastTranscript = "";
              previousTranscript = [...pendingQuestion.transcript];
              latest.current.global.setVoiceChatController((current) => ({
                ...current,
                purpose: "medication",
                endedReason: null,
                medicationTest: pendingQuestion.occurrence.isTest === true,
                conclusion: null,
                conversationHistory: [],
                contextHint: buildIntakeChatContext(pendingQuestion.occurrence, snapshot, new Date(), pendingQuestion.evidence, latest.current.options.addressMode),
                startRequestSignal: Date.now(),
              }));
              latest.current.global.setGlobalInfo({
                status: "question",
                title: "Die Sprachverbindung wird aufgebaut …",
                medicationChat: true,
                intakeOccurrence: `chat:${pendingQuestion.occurrence.key}`,
                onDismiss: () => dismiss(pendingQuestion),
              });
            },
          });
      }
      if (activeChat) {
        const controller = g.voiceChatController;
        if (controller.purpose && controller.purpose !== "medication") {
          question(activeChat);
          activeChat = null;
          return;
        }
        if (controller.isRecording || controller.isConnecting)
          chatStarted = true;
        const completeTranscript = [...previousTranscript, ...controller.conversationHistory];
        activeChat.transcript = completeTranscript;
        const transcript = JSON.stringify(completeTranscript);
        if (
          transcript !== lastTranscript &&
          controller.conversationHistory.length
        ) {
          lastTranscript = transcript;
          save(activeChat, {
            feedback: {
              completedAt: new Date().toISOString(),
              conclusion: "",
              transcript: completeTranscript,
              status: "interrupted",
            },
          });
        }
        if (controller.conclusion) {
          save(activeChat, {
            feedback: {
              completedAt: new Date().toISOString(),
              ...parseIntakeFeedback(controller.conclusion),
              transcript: completeTranscript,
              status: "completed",
            },
          });
          activeChat.phase = "done";
          activeChat.announceResult = true;
          activeChat = null;
          shown = "";
          clearIntakeNotice();
          publishDisplay(now);
        } else if (
          (controller.error && chatStarted) ||
          (chatStarted &&
            !controller.isRecording &&
            !controller.isConnecting &&
            !controller.isWaiting &&
            !controller.isAssistantTurnActive)
        ) {
          save(activeChat, {
            feedback: {
              completedAt: new Date().toISOString(),
              conclusion: "",
              transcript: completeTranscript,
              status: "interrupted",
            },
          });
          if (controller.error) chatStarted = false;
          if (!controller.error) {
            activeChat.idleEnded = controller.endedReason === "inactivity";
            question(activeChat);
            activeChat = null;
          }
        }
      }
    };
    // Live native signals only: no replay of motions captured while offline or testing.
    let triggerPending = false;
    const unsubscribePuck = window.avatarmedikiShell?.bluetooth?.onSignal(signal => {
      const now = Date.now();
      if (disposed || triggerPending || !snapshot?.enabled || snapshot.triggerSource !== "puck" ||
          snapshot.puckAddress !== signal.address || signal.test || now - snapshotAt >= 30_000 ||
          !["motion", "button"].includes(signal.kind) || !Number.isFinite(Date.parse(signal.at)) ||
          now - Date.parse(signal.at) > 15_000 || Date.parse(signal.at) > now + 2000) return;
      const session = [...sessions.values()].filter(s => s.phase === "waiting" && !s.occurrence.isTest &&
        !s.occurrence.cupRemovedAt && Date.parse(s.occurrence.scheduledAt) <= Date.parse(signal.at) &&
        now < Date.parse(s.occurrence.scheduledAt) + snapshot!.timeoutMinutes * 60_000)
        .sort((a, b) => b.occurrence.scheduledAt.localeCompare(a.occurrence.scheduledAt))[0];
      if (!session) return;
      triggerPending = true;
      void fetch(`${endpoint}/${session.occurrence.key}`, {
        method: "POST", headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ trigger: signal }), signal: AbortSignal.timeout(10_000),
      }).then(response => { if (response.ok && !disposed) return poll(); })
        .catch(() => { /* A lost signal is never a confirmed intake. */ })
        .finally(() => { triggerPending = false; });
    });
    void poll();
    const pollTimer = window.setInterval(() => void poll(), 2_000);
    const tickTimer = window.setInterval(
      tick,
      Math.max(67, options.sampleIntervalMs)
    );
    return () => {
      disposed = true;
      unsubscribePuck?.();
      releaseUpdateBlocker();
      clearInterval(pollTimer);
      clearInterval(tickTimer);
      for (const session of sessions.values()) session.continuous?.clear();
      sessions.clear();
      ownCamera(false);
      latest.current.global.setIntakeDisplay(current => current?.patientId === patientId ? null : current);
      if (shown && latest.current.global.globalInfo?.intakeOccurrence === shown)
        latest.current.global.setGlobalInfo({});
      if (ownsIntakeTime) latest.current.global.setActiveIntakeTime(null);
    };
    // Callbacks are read from latest without restarting observations on renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, options.disabled]);
}
