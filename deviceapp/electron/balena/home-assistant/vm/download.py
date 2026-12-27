"""Download and verify the pinned official HAOS image during the image build."""
import hashlib
import json
from pathlib import Path
import subprocess


def main():
    root = Path(__file__).resolve().parent
    images = json.loads((root / "images.json").read_text())
    arch = subprocess.check_output(["dpkg", "--print-architecture"], text=True).strip()
    image = images[arch]
    url = ("https://github.com/home-assistant/operating-system/releases/download/"
           f"{images['version']}/{image['asset']}")
    target = root / "seed.qcow2.xz"
    subprocess.run(["curl", "--fail", "--location", "--proto", "=https",
                    "--proto-redir", "=https", "--retry", "3", "--max-time", "1800",
                    "--output", str(target), url], check=True)
    with target.open("rb") as source:
        actual = hashlib.file_digest(source, "sha256").hexdigest()
    if actual != image["sha256"]:
        target.unlink()
        raise RuntimeError("HAOS bootstrap image SHA256 mismatch")
    print(f"Verified HAOS {images['version']} ({arch})", flush=True)


if __name__ == "__main__":
    main()
