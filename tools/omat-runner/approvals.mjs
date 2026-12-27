import { randomUUID } from 'node:crypto';
import { lstatSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const capacity = 256;

export function validImage(value) {
  if (typeof value !== 'string' || value.length > 256) return false;
  const [name, digest, ...extra] = value.split('@');
  const [registry, owner, ...path] = name.split('/');
  return !extra.length && registry === 'ghcr.io' && !!owner && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(owner)
    && path.length > 0 && path.every(part => /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(part))
    && /^sha256:[a-f0-9]{64}$/.test(digest);
}

function privatePath(path, directory) {
  const stat = lstatSync(path);
  if (stat.uid !== process.getuid() || (stat.mode & 0o777) !== (directory ? 0o700 : 0o600) ||
      !(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1)) {
    throw new Error('Runner approvals require a private, runner-owned directory and database');
  }
}

export function openApprovals(directory, staticImages) {
  // Only UI-managed runners need Node's SQLite support or writable storage.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  privatePath(resolve(directory), true);
  const filename = join(directory, 'approvals.sqlite');
  try {
    writeFileSync(filename, '', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  privatePath(filename, false);
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      PRAGMA trusted_schema = OFF;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 1000;
      CREATE TABLE IF NOT EXISTS approvals (image TEXT PRIMARY KEY, revision TEXT NOT NULL) STRICT;
    `);
    const all = db.prepare('SELECT image, revision FROM approvals ORDER BY image LIMIT ?');
    const find = db.prepare('SELECT revision FROM approvals WHERE image = ?');
    const remove = db.prepare('DELETE FROM approvals WHERE image = ?');
    // Keep counting and inserting in one transaction, including during a restart.
    const add = db.prepare(`
      INSERT INTO approvals (image, revision)
        SELECT ?, ? WHERE (SELECT COUNT(*) FROM approvals) < ?
        ON CONFLICT(image) DO NOTHING
    `);
    const list = () => {
      const rows = all.all(capacity + 1);
      if (rows.length > capacity || rows.some(row => !validImage(row.image) || !row.revision)) {
        throw new Error('Invalid runner approvals');
      }
      return rows.map(row => row.image);
    };
    // Promoting a digest to static policy must not leave a second, hidden grant.
    for (const image of list()) if (staticImages.has(image)) remove.run(image);
    return {
      list,
      revision: image => find.get(image)?.revision,
      approve(image) {
        return add.run(image, randomUUID(), capacity).changes === 1 || !!find.get(image);
      },
      revoke: image => remove.run(image),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
