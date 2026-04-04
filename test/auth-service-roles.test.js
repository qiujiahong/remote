const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { AppDatabase } = require('../src/db');
const { AuthService } = require('../src/auth-service');

function createFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-auth-roles-'));
  const config = {
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    attachTokenTtlMs: 60_000,
    databasePath: path.join(runtimeDir, 'app.sqlite'),
    sessionTtlMs: 86_400_000,
  };
  const logger = { warn: () => {} };
  const db = new AppDatabase(config, logger);
  db.initialize();
  const authService = new AuthService({ config, db, logger });
  return { authService, db, runtimeDir };
}

test('createUser generates a strong random password when omitted', () => {
  const { authService, runtimeDir } = createFixture();
  try {
    const result = authService.createUser({
      actorUserId: 1,
      context: {},
      role: 'member',
      username: 'alice',
    });

    assert.equal(result.user.username, 'alice');
    assert.equal(result.user.mustChangePassword, true);
    assert.match(result.generatedPassword, /[A-Za-z]/);
    assert.match(result.generatedPassword, /\d/);
    assert.match(result.generatedPassword, /[^A-Za-z0-9]/);
    assert.ok(result.generatedPassword.length >= 12);

    const login = authService.login({
      context: { ipAddress: '127.0.0.1', userAgent: 'test' },
      password: result.generatedPassword,
      username: 'alice',
    });
    assert.equal(login.user.username, 'alice');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});

test('role permission updates sync to users bound to that role', () => {
  const { authService, db, runtimeDir } = createFixture();
  try {
    authService.createRole({
      actorUserId: 1,
      context: {},
      key: 'developer',
      label: '开发成员',
      permissions: {
        'files.delete': false,
        'files.download': true,
        'files.rename': true,
        'files.upload': true,
        'files.view': true,
        'system.managePermissions': false,
        'system.manageUsers': false,
        'system.viewAudit': false,
        'terminal.close': true,
        'terminal.configure': true,
        'terminal.connect': true,
        'terminal.create': true,
        'terminal.delete': false,
        'terminal.editor': true,
      },
    });

    const created = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Member123!',
      role: 'developer',
      username: 'dev-user',
    });
    assert.equal(created.user.permissions['terminal.delete'], false);

    authService.updateRolePermissions({
      actorUserId: 1,
      context: {},
      permissions: {
        'files.delete': true,
        'files.download': true,
        'files.rename': true,
        'files.upload': true,
        'files.view': true,
        'system.managePermissions': false,
        'system.manageUsers': false,
        'system.viewAudit': false,
        'terminal.close': true,
        'terminal.configure': true,
        'terminal.connect': true,
        'terminal.create': true,
        'terminal.delete': true,
        'terminal.editor': true,
      },
      targetRoleKey: 'developer',
    });

    const refreshed = db.getUserByUsername('dev-user');
    const sanitized = authService.listUsers().find((user) => user.username === 'dev-user');
    assert.ok(refreshed.permissionsJson.includes('"terminal.delete":true'));
    assert.equal(sanitized.permissions['terminal.delete'], true);
    assert.equal(sanitized.permissions['files.delete'], true);
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
