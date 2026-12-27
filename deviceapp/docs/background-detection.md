# Background detection flows

The device app uses one camera owner (`VideoScanner`) for both event-triggered
and continuous background detections. Flow behavior is configured in
`src/lib/backgroundDetection.ts`.

## Pipeline

```text
trigger or continuous sampler
  -> camera observation / rolling buffer
  -> local YOLO pose scoring
  -> shared quality and diversity evidence selection
  -> server-side vision verification
  -> Companion detection-event persistence
  -> companion event timeline and feedback
```

The vision verification endpoint is still named `/api/analyzevideo` for
compatibility. Provider credentials and calls remain in the device Express
server. Evidence sent to persistence is capped at six cropped frames.

## Current flows

### Medication intake

- Trigger mode: event.
- Trigger sources: `ui_mock` and the future `pill_dispenser` device event.
- Observation: 60 seconds at ten captured frames per second (600 frames).
- YOLO processing: streaming batches of ten frames. Analysis starts during the
  observation instead of sending one 600-frame request afterwards.
- Scheduling: exclusive priority 100. Continuous lower-priority flows, including
  fall monitoring, pause until intake verification finishes and persistence is
  dispatched.
- Local relevance: hand/wrist close to the estimated mouth/head.
- Person selection: when intake tracking is enabled, person detections are
  associated across frames using box overlap, predicted movement, and normalized
  pose similarity. Every track is scored independently from hand-to-mouth
  motion and observation continuity. The winning track is then retained for
  intermediate-frame interpolation, evidence selection, and verifier crops.
  Disabling tracking in Image Analysis settings restores the previous
  largest-person-per-frame behavior.
- Verification prompt: medication intake.

### Fall

- Trigger mode: continuous.
- Sampling: one YOLO pose frame per second.
- Buffer: the latest two minutes (120 frames).
- Scheduling: shared priority 20. It may run alongside other shared samplers,
  but yields to an exclusive higher-priority flow.
- Escalation: two consecutive probable fallen poses.
- Evidence: buffered pre-event frames plus three post-event samples.
- Cooldown: two minutes after an escalation.

## Adding a flow

1. Add the type and a flow definition in `src/lib/backgroundDetection.ts`.
2. Implement its trigger or continuous sampler in the scanner orchestration.
3. Produce a normalized local relevance score from 0 to 1.
4. Reuse `selectEvidenceFrames` for episodic visual evidence.
5. Add or select a server-side verifier prompt if visual verification is
   appropriate.
6. Persist the same `DetectionEventPayload` contract.
7. Add a companion filtered view only when the event needs a dedicated user
   experience.

Long-running measurements such as walking speed and sleep/wake estimates should
reuse the camera/YOLO sampler and event API, but add an aggregation stage before
creating events. They should not send every sample or every frame to the remote
vision verifier.

## Parallelism and interruption

Every flow declares a priority, a `shared` or `exclusive` resource mode, and
whether it pauses lower priorities. Shared flows are allowed to sample the same
camera owner in parallel; new shared flows should subscribe to an existing pose
sample when their cadence aligns. An exclusive flow owns the local camera/YOLO
pipeline for its run. `shouldPauseFlow` contains the scheduling rule, so adding a
flow does not require hard-coding medication-versus-fall checks.

Medication intake is exclusive because it captures dense 15 FPS temporal
evidence. To keep local inference affordable, only every third captured frame
is sent to YOLO (5 FPS); the two intermediate frames remain available for a
later verifier pass.
The continuous fall sampler records one scheduler log when it pauses and another
when it resumes. Its interval remains active, so resumption needs no new trigger.
The fall ring buffer and consecutive-candidate counter are cleared at the pause
boundary, so detection resumes with a fresh two-minute window and evidence from
before and after a long interruption is not silently combined.
If an intake trigger arrives during the non-preemptible remote verification of a
fall candidate, one higher-priority run is retained and starts automatically as
soon as that verification releases. Repeated triggers do not create overlapping
medication runs.

## Stored data

The companion API stores event metadata and up to six evidence images. List responses
return frame metadata only; image bytes are fetched from an authenticated frame
endpoint. Each verified event also stores the token usage returned by OpenAI
(input, cached input, output, reasoning, and total tokens) and an estimated USD
cost. The estimate uses the standard `gpt-5.4` list-price snapshot captured with
the event, keeping historical costs explainable if prices change. The companion
event card displays total tokens and estimated cost; its technical details show
the full breakdown and pricing snapshot.

Caregivers can mark results correct or incorrect. A deployment should define
retention, access, and consent policies for these medical camera images.

## Live debugging on the device

Pressing `C` outside a text input opens the right-side diagnostics overlay
without starting a detection. `Escape` or the close button hides the overlay
without stopping an active flow. Starting a test from either detection app also
opens the same overlay.

The sidebar explains the configured frame rate, observation duration,
thresholds, evidence limits, and each pipeline decision. A live flow marks the
trigger, observation, YOLO, evidence selection, remote verification, and API
persistence as pending, active, complete, skipped, or failed. During observation
the sidebar shows the latest sampled image; after YOLO it switches to the most
relevant evidence image with person boxes, pose skeleton, and keypoints.

After verification, a conclusion card shows the final decision, confidence,
patient-facing answer, reasoning, supporting observations, alternatives,
token usage, model, and estimated cost. The sidebar also contains a bounded log
for camera readiness, trigger/run identifiers, capture progress, YOLO
completion, evidence selection, remote verification, API persistence, and
fall-candidate escalation. Logs contain structured metadata only; image data
and credentials are never included.

## Replaying a recorded medication test

In development, `/settings/video-recorder` can replay each saved video as an
isolated medication-intake test. The replay mirrors the event flow: it uses the
first 60 seconds of the video, captures at 15 FPS, submits every third frame to
YOLO (5 FPS), selects three to six person crops, and asks the existing
server-side intake verifier to assess them. When the verifier requests more
images, the second and third passes preferentially add retained intermediate
frames. Their person crop is interpolated from the neighboring YOLO boxes and
the diagnostics sidebar marks the evidence source and anchor frames. The
sidebar otherwise shows the same pipeline, selected overlay frame, conclusion,
tokens, and estimated cost as a live run.

The confirmation before starting makes the billed verifier call explicit. The
result is saved under `lastMedicationTest` in the recording JSON and its
matching Markdown sidecar, including frame counts, local and AI confidence,
selected frames, summary, evidence, alternatives, token use, and cost. It does
not create a detection event in the companion app: replay output must not be
treated as a real patient observation.

Short videos remain valid negative or smoke tests, but cannot prove the
60-second observation behaviour. Record at least one labelled positive clip
where the pill dispenser and the complete hand-to-mouth/swallow action are
visible, and retain an ordinary non-intake clip to monitor false positives.
