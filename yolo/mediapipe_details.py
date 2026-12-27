"""Optional detail inference. Models live only in a single low-priority worker process."""
import asyncio
import base64
import json
import io
import sys
import os
from pathlib import Path

_worker = None
_busy = False
_hand = None
_face = None
_loops = None


def contour_loops(edges):
    """Order disjoint closed MediaPipe contour connections into SVG polylines."""
    remaining = {tuple(sorted(edge)) for edge in edges}
    loops = []
    while remaining:
        a, b = min(remaining)
        remaining.remove((a, b))
        loop = [a, b]
        while loop[-1] != loop[0]:
            edge = next((edge for edge in sorted(remaining) if loop[-1] in edge), None)
            if edge is None:
                break
            remaining.remove(edge)
            loop.append(edge[1] if edge[0] == loop[-1] else edge[0])
        loops.append(loop)
    return loops


def _worker_init():
    for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
        os.environ[key] = "1"
    if hasattr(os, "nice"):
        os.nice(10)


def _infer(contents):
    global _hand, _face, _loops
    import mediapipe as mp
    import numpy as np
    from PIL import Image
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision
    from mediapipe.python.solutions import face_mesh_connections as connections
    with Image.open(io.BytesIO(contents)) as source:
        if source.width * source.height > 12_000_000:
            raise ValueError("Oversized image")
        source.thumbnail((1280, 1280))
        pixels = np.asarray(source.convert("RGB"))
    if _hand is None:
        models = Path(__file__).parent / "models"
        _hand = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(models / "hand_landmarker.task")),
            running_mode=vision.RunningMode.IMAGE, num_hands=2,
            min_hand_detection_confidence=0.6, min_hand_presence_confidence=0.6))
        _face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(models / "face_landmarker.task")),
            running_mode=vision.RunningMode.IMAGE, num_faces=2,
            min_face_detection_confidence=0.6, min_face_presence_confidence=0.6))
        _loops = [(kind, loop) for kind, edges in [
            ("lips", connections.FACEMESH_LIPS),
            ("eyes", connections.FACEMESH_LEFT_EYE),
            ("eyes", connections.FACEMESH_RIGHT_EYE),
            ("face", connections.FACEMESH_FACE_OVAL),
        ] for loop in contour_loops(edges)]
    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=pixels)
    hand_result = _hand.detect(image)
    face_result = _face.detect(image)
    def point(p):
        return {"x": round(max(0, min(1, float(p.x))), 6), "y": round(max(0, min(1, float(p.y))), 6)}
    hands = []
    for points, categories in zip(hand_result.hand_landmarks, hand_result.handedness):
        side = categories[0].category_name.lower() if categories else "unknown"
        hands.append({"side": side if side in ("left", "right") else "unknown", "points": [point(p) for p in points]})
    faces = [{"contours": [{"kind": kind, "points": [point(points[i]) for i in loop]} for kind, loop in _loops]}
             for points in face_result.face_landmarks]
    return {"version": 1, "status": "ready", "hands": hands, "faces": faces}


async def detect_details(contents):
    global _worker, _busy
    if _busy:
        raise RuntimeError("Detail worker busy")
    _busy = True
    try:
        if _worker is None or _worker.returncode is not None:
            env = {**os.environ, "OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"}
            _worker = await asyncio.create_subprocess_exec(
                sys.executable, "-u", str(Path(__file__).with_name("mediapipe_worker.py")),
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL, env=env, limit=256_000)
        _worker.stdin.write(base64.b64encode(contents) + b"\n")
        await asyncio.wait_for(_worker.stdin.drain(), timeout=2)
        line = await asyncio.wait_for(_worker.stdout.readline(), timeout=10)
        result = json.loads(line)
        if result.get("status") != "ready":
            raise RuntimeError("Detail inference failed")
        return result
    except BaseException:
        if _worker is not None and _worker.returncode is None:
            _worker.kill()
            await _worker.wait()
        _worker = None
        raise
    finally:
        _busy = False
