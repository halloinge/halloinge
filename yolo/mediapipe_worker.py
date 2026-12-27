"""Isolated process: imports neither Torch nor the YOLO application."""
import base64
import json
import sys
from mediapipe_details import _infer, _worker_init

_worker_init()
for line in sys.stdin.buffer:
    try:
        result = _infer(base64.b64decode(line.strip(), validate=True))
    except Exception:
        result = {"status": "unavailable"}
    print(json.dumps(result, separators=(",", ":")), flush=True)
