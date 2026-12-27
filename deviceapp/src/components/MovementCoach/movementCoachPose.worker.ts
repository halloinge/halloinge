import {
  PoseLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import wasmLoaderUrl from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryUrl from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import modelUrl from "./pose_landmarker_full.task?url";
import {
  mediaPipeLandmarksToPose,
  type MovementCoachPoseWorkerRequest,
  type MovementCoachPoseWorkerResponse,
} from "./movementCoachPoseProtocol";

type WorkerScope = {
  onmessage: ((event: MessageEvent<MovementCoachPoseWorkerRequest>) => void) | null;
  postMessage: (message: MovementCoachPoseWorkerResponse) => void;
};

const workerScope = self as unknown as WorkerScope;
let poseLandmarker: PoseLandmarker | null = null;
let numPoses = 1;

function postError(error: unknown, id?: number) {
  workerScope.postMessage({
    type: "error",
    id,
    message: error instanceof Error ? error.message : "Unknown MediaPipe error",
  });
}

async function createLandmarker(
  delegate: "GPU" | "CPU",
) {
  const vision = {
    // A distinct URL ensures that the loader is evaluated again if GPU setup
    // fails and the worker needs to initialize the CPU fallback.
    wasmLoaderPath:
      delegate === "GPU" ? wasmLoaderUrl : `${wasmLoaderUrl}?delegate=cpu`,
    wasmBinaryPath: wasmBinaryUrl,
  };
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: modelUrl,
      delegate,
    },
    runningMode: "VIDEO",
    numPoses,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: false,
  });
}

async function initialize() {
  poseLandmarker?.close();
  poseLandmarker = null;

  try {
    poseLandmarker = await createLandmarker("GPU");
    workerScope.postMessage({ type: "ready", delegate: "GPU" });
  } catch {
    poseLandmarker = await createLandmarker("CPU");
    workerScope.postMessage({ type: "ready", delegate: "CPU" });
  }
}

function detect(
  id: number,
  frame: ImageBitmap,
  timestamp: number,
) {
  const width = frame.width;
  const height = frame.height;
  const startedAt = performance.now();

  try {
    if (!poseLandmarker) {
      throw new Error("MediaPipe pose landmarker is not initialized");
    }
    const result = poseLandmarker.detectForVideo(frame, timestamp);
    const landmarks = result.landmarks[0] as
      | NormalizedLandmark[]
      | undefined;
    workerScope.postMessage({
      type: "result",
      id,
      pose: mediaPipeLandmarksToPose(landmarks, width, height),
      width,
      height,
      inferenceMs: performance.now() - startedAt,
      timestamp,
      landmarks: landmarks || [],
      personCount: result.landmarks.length,
    });
  } catch (error) {
    postError(error, id);
  } finally {
    frame.close();
  }
}

workerScope.onmessage = (event) => {
  const message = event.data;
  if (message.type === "initialize") {
    numPoses = message.numPoses === 2 ? 2 : 1;
    void initialize().catch((error) => {
      postError(error);
    });
    return;
  }
  detect(message.id, message.frame, message.timestamp);
};
