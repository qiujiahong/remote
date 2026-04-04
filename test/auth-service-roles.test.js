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

test('user updates can persist multiple roles and merge permissions', () => {
  const { authService, runtimeDir } = createFixture();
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
        'system.viewAudit': true,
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
      nextPassword: 'Alice123!',
      role: 'member',
      username: 'alice',
    }).user;

    const updated = authService.updateUser({
      actorUserId: 1,
      context: {},
      roles: ['member', 'developer'],
      targetUserId: created.id,
      username: 'alice',
    });

    assert.deepEqual(updated.roles, ['member', 'developer']);
    assert.equal(updated.permissions['system.viewAudit'], true);
    assert.equal(updated.permissions['terminal.delete'], true);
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

test('role member updates add and remove role bindings while preserving other roles', () => {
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
        'system.viewAudit': true,
        'terminal.close': true,
        'terminal.configure': true,
        'terminal.connect': true,
        'terminal.create': true,
        'terminal.delete': false,
        'terminal.editor': true,
      },
    });

    const alice = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Alice123!',
      role: 'member',
      username: 'alice',
    }).user;
    const bob = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Bob12345!',
      role: 'member',
      username: 'bob',
    }).user;

    authService.updateRoleMembers({
      actorUserId: 1,
      context: {},
      memberUserIds: [alice.id, bob.id],
      targetRoleKey: 'developer',
    });

    assert.deepEqual(authService.listUsers().find((user) => user.username === 'alice').roles, ['member', 'developer']);
    assert.deepEqual(authService.listUsers().find((user) => user.username === 'bob').roles, ['member', 'developer']);
    assert.equal(authService.listUsers().find((user) => user.username === 'alice').permissions['terminal.delete'], true);

    authService.updateRoleMembers({
      actorUserId: 1,
      context: {},
      memberUserIds: [bob.id],
      targetRoleKey: 'developer',
    });

    const aliceRefreshed = db.getUserByUsername('alice');
    const bobRefreshed = db.getUserByUsername('bob');
    assert.equal(aliceRefreshed.role, 'member');
    assert.equal(bobRefreshed.role, 'developer');
    assert.deepEqual(authService.listUsers().find((user) => user.username === 'alice').roles, ['member']);
    assert.deepEqual(authService.listUsers().find((user) => user.username === 'bob').roles, ['member', 'developer']);
    assert.ok(aliceRefreshed.permissionsJson.includes('"terminal.delete":true'));
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});

test('member role updates can add users back to member without removing existing members', () => {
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
        'system.viewAudit': true,
        'terminal.close': true,
        'terminal.configure': true,
        'terminal.connect': true,
        'terminal.create': true,
        'terminal.delete': false,
        'terminal.editor': true,
      },
    });

    const alice = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Alice123!',
      role: 'member',
      username: 'alice',
    }).user;
    const bob = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Bob12345!',
      role: 'developer',
      username: 'bob',
    }).user;

    authService.updateRoleMembers({
      actorUserId: 1,
      context: {},
      memberUserIds: [alice.id, bob.id],
      targetRoleKey: 'member',
    });

    const aliceRefreshed = db.getUserByUsername('alice');
    const bobRefreshed = db.getUserByUsername('bob');
    assert.equal(aliceRefreshed.role, 'member');
    assert.equal(bobRefreshed.role, 'developer');
    assert.deepEqual(authService.listUsers().find((user) => user.username === 'bob').roles, ['developer', 'member']);
    assert.ok(bobRefreshed.permissionsJson.includes('"terminal.delete":true'));
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});

test('member role updates can remove existing members when they still have other roles', () => {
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
        'system.viewAudit': true,
        'terminal.close': true,
        'terminal.configure': true,
        'terminal.connect': true,
        'terminal.create': true,
        'terminal.delete': false,
        'terminal.editor': true,
      },
    });

    const alice = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Alice123!',
      roles: ['member', 'developer'],
      username: 'alice',
    }).user;

    authService.updateRoleMembers({
      actorUserId: 1,
      context: {},
      memberUserIds: [],
      targetRoleKey: 'member',
    });

    const aliceRefreshed = db.getUserByUsername('alice');
    assert.equal(aliceRefreshed.role, 'developer');
    assert.deepEqual(authService.listUsers().find((user) => user.username === 'alice').roles, ['developer']);
    assert.ok(aliceRefreshed.permissionsJson.includes('"terminal.delete":false'));
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});

test('member role updates reject removing the sole remaining role', () => {
  const { authService, runtimeDir } = createFixture();
  try {
    const alice = authService.createUser({
      actorUserId: 1,
      context: {},
      nextPassword: 'Alice123!',
      role: 'member',
      username: 'alice',
    }).user;

    assert.throws(() => authService.updateRoleMembers({
      actorUserId: 1,
      context: {},
      memberUserIds: [],
      targetRoleKey: 'member',
    }), {
      code: 'USER_ROLE_REQUIRED',
      message: '用户 alice 至少保留一个角色',
    });

    assert.equal(authService.listUsers().find((user) => user.id === alice.id)?.role, 'member');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
