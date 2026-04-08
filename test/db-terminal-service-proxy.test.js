const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { AppDatabase } = require('../src/db');

function createLegacyProxyDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-terminal-proxy-'));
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

test('database initialization migrates legacy single proxy fields into terminal service proxy rows', () => {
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
    const proxies = db.listTerminalServiceProxiesForSession('session-1');
    assert.equal(proxies.length, 1);
    assert.equal(proxies[0].proxyPath, '/hello');
    assert.equal(proxies[0].targetUrl, 'http://127.0.0.1:9001/hello');

    const matched = db.getTerminalServiceProxyByPath('/hello');
    assert.equal(matched?.terminalSessionId, 'session-1');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});

test('replaceTerminalServiceProxies stores multiple proxies and mirrors the first proxy on the session record', () => {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-terminal-proxy-replace-'));
  const databasePath = path.join(runtimeDir, 'app.sqlite');
  const db = new AppDatabase({
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath,
  }, {
    warn: () => {},
  });

  try {
    db.initialize();
    db.createTerminalSession({
      id: 'session-2',
      ownerUserId: 1,
      displayName: 'multi-proxy',
      status: 'DETACHED',
      cwd: '/tmp/multi-proxy',
      shell: '/bin/zsh',
      runtimeMode: 'tooling',
      startupCommand: '',
      proxyPath: '',
      proxyPort: null,
      platform: 'darwin',
      tmuxSessionName: 'rda-session-2',
      createdAt: '2026-04-04T00:10:00.000Z',
    });

    db.replaceTerminalServiceProxies('session-2', [
      { proxyPath: '/hello', targetUrl: 'http://127.0.0.1:9001/hello' },
      { proxyPath: '/world', targetUrl: 'http://127.0.0.1:9002/world' },
    ], '2026-04-04T00:10:30.000Z');

    const proxies = db.listTerminalServiceProxiesForSession('session-2');
    assert.deepEqual(proxies.map((proxy) => `${proxy.proxyPath}:${proxy.targetUrl}`), [
      '/hello:http://127.0.0.1:9001/hello',
      '/world:http://127.0.0.1:9002/world',
    ]);

    const session = db.getTerminalSessionById('session-2');
    assert.equal(session.proxyPath, '/hello');
    assert.equal(session.proxyPort, 9001);
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
