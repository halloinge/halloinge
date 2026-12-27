"""Start the tunnel only after a kiosk selection. Stop it on server changes."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import time

from session import domain

ROOT = Path('/var/lib/omat-connect')
STATUS = Path('/run/connect/ready')


def selection():
    try:
        return (ROOT / 'selection').read_text().strip()
    except FileNotFoundError:
        return ''


def main():
    while True:
        STATUS.unlink(missing_ok=True)
        base = selection()
        if not base or base == 'local':
            time.sleep(1)
            continue
        domain(base)
        key = ROOT / hashlib.sha256(base.encode()).hexdigest()
        token = key.read_text().strip()
        device = hashlib.sha256(('device:' + token).encode()).hexdigest()[:24]
        env = dict(os.environ, OMAT_CONNECT_HOST=device + '.' + base, OMAT_KEY_FILE=str(key))
        with subprocess.Popen([sys.executable, 'agent.py'], env=env) as child:
            while child.poll() is None and selection() == base:
                time.sleep(0.5)
            if child.poll() is None:
                child.terminate()
            child.wait(timeout=5)


if __name__ == '__main__':
    main()
