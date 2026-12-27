# YOLO Pose Detection Service

FastAPI service for real-time pose estimation. By default it now tries `yolo26n-pose.pt` and runs inference at `YOLO_IMGSZ=320` for higher throughput.

## Quick Start

### Local Development

```bash
# Create virtual environment (first time only)
python3 -m venv yolo-env

# Activate virtual environment
source yolo-env/bin/activate  # macOS/Linux
# or: yolo-env\Scripts\activate  # Windows

# Install dependencies
pip install -r requirements.txt
python download_mediapipe_models.py

# Start the server (runs on port 8000)
python yolo_server.py
```

### Docker Deployment

The service runs automatically in the multi-service stack:

```bash
# From project root
docker-compose up --build
```

Service available at `http://localhost:8000`

## API Endpoints

- **POST /yolo/detect** - Upload image for pose detection

  - Accepts: `multipart/form-data` with image file
  - Returns: JSON with keypoints, bounding boxes, skeleton connections

- **GET /health** - Health check endpoint

## Model

Uses `yolo26n-pose.pt` with `YOLO_IMGSZ=320` by default. If that checkpoint is unavailable in your runtime, set `YOLO_MODEL=yolo11n-pose.pt` or another supported pose checkpoint.

## Dependencies

See [requirements.txt](requirements.txt) for full list. Core dependencies:

- `ultralytics` - YOLO model
- `fastapi` - Web framework
- `opencv-python` - Image processing

## Optional MediaPipe details

The companion setting “Finger und Gesicht mit MediaPipe mitgenerieren” defaults to off. It enables stored hand/face overlays (including body previews) for new recordings and tests. It does not alter medication decisions or the DeepAI evidence set. After the main analysis, the device sends by default at most 30 original frames sequentially to same-origin `POST /api/mediapipe`, prioritizing evidence frames and filling the remaining budget across the recording. The route forwards to `POST /mediapipe/detect` on this service. No original detail images are persisted.

MediaPipe 0.10.18 is pinned because it supplies Python 3.9–3.12 wheels including Linux ARM64. Official version-1 hand/face task bundles are downloaded and SHA-256 verified at image build time. No model download occurs during recording. A lazy, isolated, low-priority Python process handles one image at a time, with no request queue and a 10-second inference deadline. Input is limited to 4 MB and 12 megapixels, capped to a 1280-pixel longest side for inference. By default the client caps optional work to 45 seconds. Both modes stop after two consecutive errors. The worker is killed on timeout/failure; normal YOLO inference remains independent.

The versioned details payload stores at most two hands (21 points each) and two faces (lip, eye and oval contours). Coordinates are normalized by the service and mapped to the stored JPEG dimensions by the client. There are no fabricated point confidence scores. Empty detections, unavailable results and budget-skipped frames remain distinguishable. Old records without details still display normally; original images are required to generate new details.

Verify: `python -m unittest test_mediapipe_details.py`, API tests `tests/unit/intakeMediaPipe.test.ts`, and the companion animation tests. Actual camera quality and shared-server load require deployment checks; model benchmark numbers are not end-to-end latency guarantees.

The optional “Alle Vorschauframes mit MediaPipe verarbeiten” intake setting removes the default 30-frame selection and 45-second total budget for new preview runs. Every captured preview frame is attempted sequentially after the main analysis; request timeouts, cancellation and the two-consecutive-service-failures cutoff still apply. This increases background compute and completion time. The setting has no effect while MediaPipe is disabled. Rendering spatially associates unambiguous hand wrists and face outlines with YOLO body joints; stored model coordinates and medication decisions are unchanged.
