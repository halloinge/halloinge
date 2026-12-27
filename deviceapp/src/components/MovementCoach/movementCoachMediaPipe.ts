import type { PoseDetection } from "./movementCoachEngine";
import type {
  MovementCoachPoseWorkerRequest,
  MovementCoachPoseWorkerResponse,
  MediaPipePoseLandmark,
} from "./movementCoachPoseProtocol";

export type MovementCoachPoseFrame = {
  pose: PoseDetection | null;
  width: number;
  height: number;
  inferenceMs: number;
  timestamp: number;
  landmarks: MediaPipePoseLandmark[];
  personCount: number;
};

type PendingDetection = {
  resolve: (frame: MovementCoachPoseFrame) => void;
  reject: (error: Error) => void;
};

export class MovementCoachMediaPipe {
  private readonly worker: Worker;
  private readonly ready: Promise<void>;
  private readonly pending = new Map<number, PendingDetection>();
  private nextDetectionId = 1;
  private closed = false;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((error: Error) => void) | null = null;

  constructor(numPoses: 1 | 2 = 1) {
    this.worker = new Worker(
      new URL("./movementCoachPose.worker.ts", import.meta.url),
      { type: "module", name: "movement-coach-mediapipe" },
    );
    this.ready = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // The worker may be stopped before the first frame requests readiness.
    // Keep that lifecycle from surfacing as an unhandled rejection.
    void this.ready.catch(() => undefined);
    this.worker.onmessage = (
      event: MessageEvent<MovementCoachPoseWorkerResponse>,
    ) => this.handleMessage(event.data);
    this.worker.onerror = (event) => {
      this.fail(new Error(event.message || "MediaPipe worker failed"));
    };

    this.post({ type: "initialize", numPoses });
  }

  async detect(video: HTMLVideoElement, timestamp = performance.now()): Promise<MovementCoachPoseFrame> {
    await this.ready;
    if (this.closed) {
      throw new Error("MediaPipe pose analyzer is closed");
    }

    const frame = await createImageBitmap(video);
    const id = this.nextDetectionId;
    this.nextDetectionId += 1;

    return new Promise<MovementCoachPoseFrame>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage(
          {
            type: "detect",
            id,
            frame,
            timestamp,
          } satisfies MovementCoachPoseWorkerRequest,
          [frame],
        );
      } catch (error) {
        this.pending.delete(id);
        frame.close();
        reject(
          error instanceof Error ? error : new Error("Frame transfer failed"),
        );
      }
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    this.fail(new Error("MediaPipe pose analyzer was stopped"));
  }

  private post(message: MovementCoachPoseWorkerRequest) {
    this.worker.postMessage(message);
  }

  private handleMessage(message: MovementCoachPoseWorkerResponse) {
    if (message.type === "ready") {
      this.resolveReady?.();
      this.resolveReady = null;
      this.rejectReady = null;
      return;
    }
    if (message.type === "error") {
      const error = new Error(message.message);
      if (message.id !== undefined) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        pending?.reject(error);
      } else {
        this.fail(error);
      }
      return;
    }

    const pending = this.pending.get(message.id);
    this.pending.delete(message.id);
    pending?.resolve({
      pose: message.pose,
      width: message.width,
      height: message.height,
      inferenceMs: message.inferenceMs,
      timestamp: message.timestamp,
      landmarks: message.landmarks,
      personCount: message.personCount,
    });
  }

  private fail(error: Error) {
    this.rejectReady?.(error);
    this.resolveReady = null;
    this.rejectReady = null;
    this.pending.forEach(({ reject }) => reject(error));
    this.pending.clear();
  }
}
