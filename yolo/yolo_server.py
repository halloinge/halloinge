from fastapi import FastAPI, File, UploadFile, HTTPException
from mediapipe_details import detect_details
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO
import uvicorn
import cv2
import numpy as np
import os
import datetime
from time import perf_counter

# Load the configured model name. Ultralytics can resolve local weights or
# download a known model name automatically if the file is not present yet.
MODEL_NAME = os.getenv("YOLO_MODEL", "yolo26n-pose.pt")
MODEL_IMGSZ = int(os.getenv("YOLO_IMGSZ", "320"))
PORT = int(os.getenv("PORT", "8000"))
model = YOLO(MODEL_NAME)

app = FastAPI()

# Enable CORS (optional but useful for testing)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok"}

# --- replace old SKELETON with the official COCO connections ---
SKELETON = [
    [15, 13], [13, 11],  # left ankle → left knee → left hip
    [16, 14], [14, 12],  # right ankle → right knee → right hip
    [11, 12],            # left hip ↔ right hip
    [5, 11], [6, 12],    # left shoulder → left hip, right shoulder → right hip
    [5, 6],              # left shoulder ↔ right shoulder
    [5, 7], [7, 9],      # left shoulder → left elbow → left wrist
    [6, 8], [8, 10],     # right shoulder → right elbow → right wrist
    [1, 2],              # left eye ↔ right eye
    [0, 1], [0, 2],      # nose → left eye, nose → right eye
    [1, 3], [2, 4],      # left eye → left ear, right eye → right ear
    [3, 5], [4, 6]       # left ear → left shoulder, right ear → right shoulder
]

@app.post("/mediapipe/detect")
async def detect_media_pipe(file: UploadFile = File(...)):
    contents = await file.read(4_000_001)
    if len(contents) > 4_000_000:
        raise HTTPException(status_code=413, detail="Image too large")
    try:
        return await detect_details(contents)
    except Exception:
        # Optional detail failures never fail the YOLO service or disclose internals.
        raise HTTPException(status_code=503, detail="Hand and face details unavailable")


@app.post("/yolo/detect")
async def detect_image(file: UploadFile = File(...)):
    started = perf_counter()
    timing = {}
    try:
        contents = await file.read()
        print(f"[DEBUG] read {len(contents)} bytes from upload")
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            timing["decodeMs"] = (perf_counter() - started) * 1000
            return {"error": "failed to decode image", "timing": timing}

        timing["decodeMs"] = (perf_counter() - started) * 1000
        print(f"[DEBUG] running model inference with imgsz={MODEL_IMGSZ}…")
        results = model(img, imgsz=MODEL_IMGSZ)
        print(f"[DEBUG] got {len(results)} results")

        for output_key, speed_key in [("preprocessMs", "preprocess"), ("inferenceMs", "inference"), ("postprocessMs", "postprocess")]:
            values = [r.speed.get(speed_key) for r in results if r.speed.get(speed_key) is not None]
            if values:
                timing[output_key] = sum(values)
        detections = []
        for r in results:
            for idx, box in enumerate(r.boxes):
                cls_id = int(box.cls[0])
                conf = float(box.conf[0])
                x1, y1, x2, y2 = map(float, box.xyxy[0])
                det = {
                    "class_id": cls_id,
                    "class_name": model.names[cls_id],
                    "confidence": conf,
                    "box": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                }

                # ---- SAFE KEYPOINT EXTRACTION ----
                kpts_attr = getattr(r, "keypoints", None)
                if kpts_attr is not None:
                    try:
                        # 1) pull out the torch tensor if present
                        if hasattr(kpts_attr, "data"):
                            raw = kpts_attr.data[idx]               # torch.Tensor
                            arr = raw.detach().cpu().numpy()        # → np array
                        else:
                            raw = kpts_attr[idx]                    # list or np
                            arr = np.array(raw)

                        # 2) force into shape (n_keypoints, 3)
                        arr = arr.reshape(-1, 3)

                        # 3) build the JSONable list
                        det["keypoints"] = [
                            {"x": float(x), "y": float(y), "confidence": float(c)}
                            for x, y, c in arr
                        ]

                        # Tell consumers which geometry is available. The
                        # default Ultralytics pose models expose the 17 COCO
                        # body keypoints (wrists, but no mouth/fingers), while
                        # whole-body models may expose 59+ points including
                        # both hands.
                        keypoint_count = int(arr.shape[0])
                        det["keypoint_count"] = keypoint_count
                        det["keypoint_schema"] = (
                            "wholebody59"
                            if keypoint_count >= 59
                            else "coco17"
                            if keypoint_count == 17
                            else "unknown"
                        )

                        # 4) split hands if full 59 pts
                        if arr.shape[0] >= 59:
                            det["left_hand_keypoints"]  = det["keypoints"][17:38]
                            det["right_hand_keypoints"] = det["keypoints"][38:59]

                        # 5) always include your skeleton
                        det["skeleton"] = SKELETON

                    except Exception as e:
                        print(f"[WARN] failed to parse keypoints for det {idx}: {e}")

                detections.append(det)
        print(f"[DEBUG] built {len(detections)} JSON detections")

        # ---- overlay + save ----
        #print("[DEBUG] plotting overlay…")
        # plot() returns a PIL.Image in latest ultralytics
        # overlay_pil = results[0].plot()
        # convert PIL RGB → BGR numpy
        #overlay = cv2.cvtColor(np.array(overlay_pil), cv2.COLOR_RGB2BGR)
        # print(f"[DEBUG] overlay shape {overlay.shape}, dtype {overlay.dtype}")

        #out_dir = os.path.join(os.path.dirname(__file__), "overlays")
        #os.makedirs(out_dir, exist_ok=True)
        #fname = datetime.datetime.now().strftime("%Y%m%d_%H%M%S_%f") + ".jpg"
        #out_path = os.path.join(out_dir, fname)

        #if not cv2.imwrite(out_path, overlay):
        #    print("[WARN] cv2.imwrite returned False")
        #else:
        #    print(f"[yolo_server] saved overlay image: {out_path}")

        timing["serverMs"] = (perf_counter() - started) * 1000
        return {"detections": detections, "timing": timing}

    except Exception as e:
        print(f"[ERROR] {e}")
        timing["serverMs"] = (perf_counter() - started) * 1000
        return {"error": str(e), "timing": timing}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
