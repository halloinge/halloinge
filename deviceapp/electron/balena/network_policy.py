"""Persistent radio policy, with a crash-recoverable remote switch transaction."""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import time

MODES = ('wifi-preferred', 'wifi-only', 'sim-only')
STATE = Path('/data/network-policy.json')
NM_ENV = {**os.environ, 'LC_ALL': 'C'}


def read():
    try:
        state = json.loads(STATE.read_text())
        if state.get('mode') not in MODES:
            raise ValueError('Invalid mode')
        return state
    except FileNotFoundError:
        return {'mode': 'wifi-preferred'}


def save(state):
    STATE.parent.mkdir(parents=True, exist_ok=True)
    temporary = STATE.with_suffix('.tmp')
    with temporary.open('w') as output:
        json.dump(state, output)
        output.flush()
        os.fsync(output.fileno())
    temporary.replace(STATE)


def radios():
    return {radio: subprocess.check_output(['nmcli', 'radio', radio], text=True, timeout=10, env=NM_ENV).strip() == 'enabled'
            for radio in ('wifi', 'wwan')}


def apply(values):
    current = radios()
    # Always enable the replacement before disabling the old connection.
    for enabled in (True, False):
        for radio, value in values.items():
            if value == enabled and current[radio] != value:
                subprocess.run(['nmcli', 'radio', radio, 'on' if value else 'off'],
                               check=True, capture_output=True, timeout=10, env=NM_ENV)


def desired(mode):
    if mode not in MODES:
        raise ValueError('Invalid mode')
    return {'wifi': mode != 'sim-only', 'wwan': mode != 'wifi-only'}


def balance_routes():
    # Recreate modem IPv6 routing immediately when leaving IPv4-only Wi-Fi.
    # The provisioning worker shares our lock and cannot do this during a switch.
    from cellular import Host
    host = Host()
    host.balance_ipv6(host.profiles())


def recover(state):
    if 'pending' in state:
        apply(state['pending'])
        balance_routes()
        state = {'mode': state['mode']}
        save(state)
    return state


def maintain(callback=None):
    """The worker recovers an interrupted switch after the helper releases its lock."""
    STATE.parent.mkdir(parents=True, exist_ok=True)
    with STATE.with_suffix('.lock').open('w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return None
        state = recover(read())
        # Preserve existing provisioning behaviour until a policy was explicitly set.
        if STATE.exists():
            apply(desired(state['mode']))
        if callback:
            callback(state['mode'])
        return state['mode']


def reachable(kind, deadline):
    while time.monotonic() < deadline:
        rows = subprocess.check_output(['nmcli', '-t', '-f', 'DEVICE,TYPE,STATE', 'device', 'status'],
                                       text=True, timeout=10, env=NM_ENV).splitlines()
        for row in rows:
            fields = row.split(':')
            if len(fields) != 3 or fields[1] != kind or fields[2] != 'connected':
                continue
            try:
                result = subprocess.run([sys.executable, str(Path(__file__).with_name('cellular-check.py')),
                                         fields[0], os.environ.get('KIOSK_URL', 'https://omat.wirewire.de'), kind],
                                        capture_output=True, text=True, timeout=12)
                if json.loads(result.stdout).get('internet') is True:
                    return True
            except (subprocess.SubprocessError, ValueError):
                pass
        time.sleep(2)
    return False


def switch(mode):
    desired(mode)  # Validate before touching the filesystem or radios.
    STATE.parent.mkdir(parents=True, exist_ok=True)
    with STATE.with_suffix('.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = recover(read())
        previous = radios()
        save({'mode': state['mode'], 'pending': previous})
        try:
            target = desired(mode)
            apply({radio: True for radio, enabled in target.items() if enabled})
            kind = 'gsm' if mode == 'sim-only' else 'wifi'
            apply(target)
            balance_routes()
            if mode != 'wifi-preferred' and not reachable(kind, time.monotonic() + 40):
                raise RuntimeError('Die Internetprüfung ist fehlgeschlagen. Die bisherige Einstellung wurde wiederhergestellt.')
            save({'mode': mode})
            return {'mode': mode}
        except Exception:
            # Leave the journal intact if recovery fails, so the worker retries it.
            recover(read())
            raise


if __name__ == '__main__':
    try:
        if sys.argv[1] == 'status':
            print(json.dumps({'mode': read()['mode']}))
        elif sys.argv[1] == 'set':
            print(json.dumps(switch(sys.argv[2])))
        else:
            raise ValueError('Invalid operation')
    except Exception:
        print(json.dumps({'error': 'Verbindungsmodus konnte nicht übernommen werden. Die bisherige Einstellung wird wiederhergestellt; bitte den Gerätestatus prüfen.'}))
        sys.exit(1)
