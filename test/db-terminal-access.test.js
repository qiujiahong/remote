const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');

const { AppDatabase } = require('../src/db');
const {
  defaultPermissionsForRole,
  parseTerminalAccessJson,
  stringifyPermissions,
  stringifyRoleKeys,
  stringifyTerminalAccessPermissions,
} = require('../src/permissions');
const { hashPassword } = require('../src/security');

function createDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-'));
  const config = {
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath: path.join(runtimeDir, 'app.sqlite'),
  };
  const logger = {
    warn: () => {},
  };
  const db = new AppDatabase(config, logger);
  db.initialize();

  const now = new Date().toISOString();
  const member = db.createUser({
    username: 'member-1',
    passwordHash: hashPassword('password123'),
    role: 'member',
    roleKeysJson: stringifyRoleKeys(['member'], 'member'),
    permissionsJson: stringifyPermissions(defaultPermissionsForRole('member'), 'member'),
    createdAt: now,
    updatedAt: now,
  });

  db.createTerminalSession({
    id: 'session-1',
    ownerUserId: 1,
    displayName: 'terminal-1',
    status: 'EXITED',
    cwd: runtimeDir,
    shell: '/bin/zsh',
    startupCommand: '',
    platform: process.platform,
    tmuxSessionName: 'rda-session-1',
    createdAt: now,
  });

  db.upsertTerminalRoleAccessGrant({
    terminalSessionId: 'session-1',
    roleKey: 'member',
    permissionsJson: stringifyTerminalAccessPermissions({
      'terminal.connect': true,
      'files.view': true,
    }),
    createdAt: now,
    updatedAt: now,
  });

  db.replaceTerminalServiceProxies('session-1', [
    { proxyPath: '/session-1-ui', targetUrl: 'http://localhost:13001/session-1-ui' },
  ], now);

  return { db, member, runtimeDir };
}

function createLegacyUserGrantDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-legacy-terminal-access-'));
  const databasePath = path.join(runtimeDir, 'app.sqlite');
  const sqlite = new DatabaseSync(databasePath);
  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      role_keys_json TEXT NOT NULL DEFAULT '[]',
      permissions_json TEXT NOT NULL DEFAULT '{}',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE roles (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      is_system_role INTEGER NOT NULL DEFAULT 0,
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
      external_service_url TEXT NOT NULL DEFAULT '',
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

    CREATE TABLE terminal_access_grants (
      terminal_session_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (terminal_session_id, user_id)
    );
  `);

  const now = '2026-04-05T10:00:00.000Z';
  sqlite.prepare(`
    INSERT INTO users (id, username, password_hash, role, role_keys_json, permissions_json, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    1,
    'admin',
    'hash',
    'admin',
    stringifyRoleKeys(['admin'], 'admin'),
    stringifyPermissions({}, 'admin'),
    0,
    now,
    now,
  );
  sqlite.prepare(`
    INSERT INTO users (id, username, password_hash, role, role_keys_json, permissions_json, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    2,
    'member-1',
    'hash',
    'member',
    stringifyRoleKeys(['member'], 'member'),
    stringifyPermissions(defaultPermissionsForRole('member'), 'member'),
    0,
    now,
    now,
  );

  sqlite.prepare(`
    INSERT INTO terminal_sessions (
      id, owner_user_id, display_name, status, cwd, shell, runtime_mode, startup_command,
      external_service_url, proxy_port, proxy_path, platform, tmux_session_name, created_at, active_connection_count
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'session-1',
    1,
    'terminal-1',
    'DETACHED',
    runtimeDir,
    '/bin/zsh',
    'workspace',
    '',
    '',
    null,
    '',
    process.platform,
    'rda-session-1',
    now,
    0,
  );

  sqlite.prepare(`
    INSERT INTO terminal_access_grants (terminal_session_id, user_id, permissions_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    'session-1',
    2,
    stringifyTerminalAccessPermissions({
      'terminal.connect': true,
      'files.view': true,
    }),
    now,
    now,
  );

  sqlite.close();
  return { databasePath, runtimeDir };
}

test('deleting a terminal session removes associated role terminal access grants', () => {
  const fixture = createDatabaseFixture();
  try {
    assert.ok(fixture.db.getTerminalRoleAccessGrant('session-1', 'member'));
    assert.ok(fixture.db.getTerminalServiceProxyByPath('/session-1-ui'));

    fixture.db.deleteTerminalSession('session-1');

    assert.equal(fixture.db.getTerminalSessionById('session-1'), undefined);
    assert.equal(fixture.db.getTerminalRoleAccessGrant('session-1', 'member'), undefined);
    assert.equal(fixture.db.getTerminalServiceProxyByPath('/session-1-ui'), undefined);
  } finally {
    fs.rmSync(fixture.runtimeDir, { force: true, recursive: true });
  }
});

test('database initialization migrates legacy user terminal access grants into role grants', () => {
  const { databasePath, runtimeDir } = createLegacyUserGrantDatabaseFixture();
  const db = new AppDatabase({
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath,
  }, {
    warn: () => {},
  });

  try {
    db.initialize();
    const roleGrant = db.getTerminalRoleAccessGrant('session-1', 'member');
    assert.ok(roleGrant);
    assert.equal(parseTerminalAccessJson(roleGrant.permissionsJson)['terminal.connect'], true);
    assert.equal(parseTerminalAccessJson(roleGrant.permissionsJson)['files.view'], true);
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
