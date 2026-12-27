"""One-time invitations for Connect, managed only from the operator console."""
import argparse
from contextlib import closing
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import sys
import time

ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
DATABASE = '/var/lib/omat-relay/devices.sqlite3'
# Reserved value outside the range of real Unix timestamps. Existing relays
# also preserve these rows during cleanup and accept them on first use.
NO_EXPIRY = 2**63 - 1


def digest(value):
    return hashlib.sha256(value.encode('ascii')).hexdigest()


class Registry:
    def __init__(self, path=DATABASE):
        self.db = sqlite3.connect(path, timeout=3)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS invites (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, hash TEXT NOT NULL, revoked INTEGER DEFAULT 0);
        """)

    def invite(self, hours=168):
        if hours is not None and not 1 <= hours <= 720:
            raise ValueError('Choose 1 to 720 hours')
        code = ''.join(secrets.choice(ALPHABET) for _ in range(16))
        now = int(time.time())
        expiry = NO_EXPIRY if hours is None else now + 3600 * hours
        with self.db:
            self.db.execute('DELETE FROM invites WHERE expires <= ?', (now,))
            self.db.execute('INSERT INTO invites VALUES (?,?)', (digest(code), expiry))
        return '-'.join(code[i:i+4] for i in range(0, 16, 4))

    def keep_invite(self, fingerprint):
        # Never reinsert a consumed, cancelled or expired invitation.
        with self.db:
            return self.db.execute('UPDATE invites SET expires=? WHERE hash=? AND expires>?',
                                   (NO_EXPIRY, fingerprint, int(time.time()))).rowcount == 1

    def cancel_invite(self, fingerprint):
        with self.db:
            return self.db.execute('DELETE FROM invites WHERE hash=?', (fingerprint,)).rowcount == 1

    def active(self, device):
        return self.db.execute('SELECT 1 FROM devices WHERE id=? AND revoked=0', (device,)).fetchone() is not None

    def authorize(self, device, token, code):
        if not hmac.compare_digest(device, digest('device:' + token)[:24]):
            return False
        row = self.db.execute('SELECT hash, revoked FROM devices WHERE id=?', (device,)).fetchone()
        if row:
            # Idempotent after a lost response. Revocation is permanent.
            return not row[1] and hmac.compare_digest(row[0], digest(token))
        if not re.fullmatch(f'[{ALPHABET}]{{16}}', code):
            return False
        with self.db:
            consumed = self.db.execute('DELETE FROM invites WHERE hash=? AND expires>?', (digest(code), int(time.time())))
            if consumed.rowcount != 1:
                return False
            self.db.execute('INSERT INTO devices(id, hash) VALUES (?,?)', (device, digest(token)))
        return True

    def revoke(self, device):
        with self.db:
            return self.db.execute('UPDATE devices SET revoked=1 WHERE id=?', (device,)).rowcount == 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    command = parser.add_subparsers(dest='command', required=True)
    validity = command.add_parser('invite').add_mutually_exclusive_group()
    validity.add_argument('--hours', type=int, default=168)
    validity.add_argument('--no-expiry', action='store_true')
    command.add_parser('keep-invite', help='Remove expiry from one valid invitation by SHA-256 on stdin')
    command.add_parser('cancel-invite', help='Withdraw one unused invitation by SHA-256 on stdin')
    command.add_parser('revoke').add_argument('device')
    args = parser.parse_args()
    os.umask(0o077)
    registry = Registry()
    with closing(registry.db):
        if args.command == 'invite':
            if not 1 <= args.hours <= 720:
                parser.error('Choose 1 to 720 hours')
            print(registry.invite(None if args.no_expiry else args.hours))
        elif args.command in ('keep-invite', 'cancel-invite'):
            fingerprint = sys.stdin.readline().strip()
            if not re.fullmatch('[a-f0-9]{64}', fingerprint):
                parser.error('Expected an invitation fingerprint on stdin')
            if args.command == 'keep-invite':
                if not registry.keep_invite(fingerprint):
                    parser.error('No matching unused, valid invitation')
                print('Invitation valid until first use')
            else:
                if not registry.cancel_invite(fingerprint):
                    parser.error('No matching unused invitation')
                print('Invitation cancelled')
        elif not registry.revoke(args.device):
            parser.error('Unknown device')
