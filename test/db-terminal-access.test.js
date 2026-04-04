const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { AppDatabase } = require('../src/db');
const { defaultPermissionsForRole, stringifyPermissions, stringifyTerminalAccessPermissions } = require('../src/permissions');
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

  db.upsertTerminalAccessGrant({
    terminalSessionId: 'session-1',
    userId: member.id,
    permissionsJson: stringifyTerminalAccessPermissions({
      'terminal.connect': true,
      'files.view': true,
    }),
    createdAt: now,
    updatedAt: now,
  });

  return { db, member };
}

test('deleting a terminal session removes associated terminal access grants', () => {
  const fixture = createDatabaseFixture();
  assert.ok(fixture.db.getTerminalAccessGrant('session-1', fixture.member.id));

  fixture.db.deleteTerminalSession('session-1');

  assert.equal(fixture.db.getTerminalSessionById('session-1'), undefined);
  assert.equal(fixture.db.getTerminalAccessGrant('session-1', fixture.member.id), undefined);
});
