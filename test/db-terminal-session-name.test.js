const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { AppDatabase } = require('../src/db');

function createLegacyDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-terminal-name-'));
  const databasePath = path.join(runtimeDir, 'app.sqlite');
  const sqlite = new DatabaseSync(databasePath);
  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      permissions_json TEXT NOT NULL DEFAULT '{}',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE terminal_sessions (
      id TEXT PRIMARY KEY,
      owner_user_id INTEGER NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL,
      cwd TEXT NOT NULL,
      shell TEXT NOT NULL,
      runtime_mode TEXT NOT NULL DEFAULT 'workspace',
      startup_command TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL,
      tmux_session_name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_attached_at TEXT,
      closed_at TEXT,
      exit_reason TEXT,
      active_connection_count INTEGER NOT NULL DEFAULT 0
    );
  `);

  sqlite.prepare(`
    INSERT INTO users (id, username, password_hash, role, permissions_json, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(1, 'admin', 'hash', 'admin', '{}', 0, '2026-04-04T00:00:00.000Z', '2026-04-04T00:00:00.000Z');

  const insertTerminal = sqlite.prepare(`
    INSERT INTO terminal_sessions (
      id, owner_user_id, display_name, status, cwd, shell, runtime_mode, startup_command,
      platform, tmux_session_name, created_at, active_connection_count
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTerminal.run(
    'session-running',
    1,
    'ws-verify',
    'RUNNING',
    '/tmp/ws-verify',
    '/bin/zsh',
    'workspace',
    '',
    'darwin',
    'rda-session-running',
    '2026-04-04T00:05:00.000Z',
    1,
  );
  insertTerminal.run(
    'session-exited',
    1,
    'WS-VERIFY',
    'EXITED',
    '/tmp/ws-verify-old',
    '/bin/zsh',
    'workspace',
    '',
    'darwin',
    'rda-session-exited',
    '2026-04-04T00:04:00.000Z',
    0,
  );

  sqlite.close();
  return { databasePath, runtimeDir };
}

test('database initialization cleans legacy duplicate terminal names and keeps lookup case-insensitive', () => {
  const { databasePath, runtimeDir } = createLegacyDatabaseFixture();
  const db = new AppDatabase({
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath,
  }, {
    warn: () => {},
  });

  try {
    db.initialize();

    const duplicates = db.db.prepare(`
      SELECT COUNT(*) AS count
      FROM (
        SELECT owner_user_id, lower(display_name), COUNT(*) AS bucket_count
        FROM terminal_sessions
        GROUP BY owner_user_id, lower(display_name)
        HAVING bucket_count > 1
      )
    `).get();
    assert.equal(duplicates.count, 0);

    const remaining = db.listTerminalSessionsForUser(1);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].displayName, 'ws-verify');
    assert.equal(db.getTerminalSessionByOwnerAndName(1, 'WS-VERIFY')?.id, 'session-running');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
