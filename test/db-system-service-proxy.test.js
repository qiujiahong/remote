const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { AppDatabase } = require('../src/db');

function createLegacyProxyDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-system-proxy-'));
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
      proxy_port INTEGER,
      proxy_path TEXT NOT NULL DEFAULT '',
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

  sqlite.prepare(`
    INSERT INTO terminal_sessions (
      id, owner_user_id, display_name, status, cwd, shell, runtime_mode, startup_command,
      proxy_port, proxy_path, platform, tmux_session_name, created_at, active_connection_count
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'session-1',
    1,
    'hello-service',
    'DETACHED',
    '/tmp/hello',
    '/bin/zsh',
    'tooling',
    '',
    9001,
    '/hello',
    'darwin',
    'rda-session-1',
    '2026-04-04T00:05:00.000Z',
    0,
  );

  sqlite.close();
  return { databasePath, runtimeDir };
}

test('database initialization migrates legacy terminal proxies into system service proxies', () => {
  const { databasePath, runtimeDir } = createLegacyProxyDatabaseFixture();
  const db = new AppDatabase({
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath,
  }, {
    warn: () => {},
  });

  try {
    db.initialize();
    const proxies = db.listManagedServiceProxies();
    assert.deepEqual(proxies.map((proxy) => ({
      ownerSessionId: proxy.ownerSessionId,
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    })), [
      { ownerSessionId: 'session-1', proxyPath: '/hello', targetUrl: 'http://127.0.0.1:9001/hello' },
    ]);

    const matched = db.getManagedServiceProxyByPath('/hello');
    assert.equal(matched?.targetUrl, 'http://127.0.0.1:9001/hello');
    assert.equal(matched?.ownerSessionId, 'session-1');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
