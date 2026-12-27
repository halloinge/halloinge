"""Fetch the pinned official task bundles at build time; never during a recording."""
from pathlib import Path
from urllib.request import urlopen
import hashlib

MODELS = {
    "hand_landmarker.task": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}

HASHES = {
    "hand_landmarker.task": "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
    "face_landmarker.task": "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
}

def download():
    target = Path(__file__).parent / "models"
    target.mkdir(exist_ok=True)
    for name, url in MODELS.items():
        with urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != HASHES[name]:
            raise ValueError("Model checksum mismatch: " + name)
        print(name, "verified")
        (target / name).write_bytes(data)

if __name__ == "__main__":
    download()
