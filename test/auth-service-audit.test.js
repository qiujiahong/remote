const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { AppDatabase } = require('../src/db');
const { AuthService } = require('../src/auth-service');

function createAuditFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-auth-audit-'));
  const config = {
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    attachTokenTtlMs: 60_000,
    databasePath: path.join(runtimeDir, 'app.sqlite'),
  };
  const logger = { warn: () => {} };
  const db = new AppDatabase(config, logger);
  db.initialize();
  const authService = new AuthService({ config, db, logger });
  return { authService, db, runtimeDir };
}

test('listAuditLogs returns parsed metadata and newest-first records', () => {
  const { authService, db, runtimeDir } = createAuditFixture();
  try {
    const member = db.createUser({
      createdAt: '2026-04-04T00:00:00.000Z',
      mustChangePassword: false,
      passwordHash: 'hash',
      permissionsJson: '{}',
      role: 'member',
      updatedAt: '2026-04-04T00:00:00.000Z',
      username: 'member',
    });

    db.insertAuditLog({
      id: 'audit-old',
      userId: member.id,
      eventType: 'terminal.session.created',
      targetType: 'terminal_session',
      targetId: 'session-1',
      result: 'success',
      ipAddress: '127.0.0.1',
      userAgent: 'test-agent',
      metadataJson: '{"cwd":"/tmp/project"}',
      createdAt: '2026-04-04T00:00:00.000Z',
    });

    db.insertAuditLog({
      id: 'audit-new',
      userId: member.id,
      eventType: 'auth.profile.updated',
      targetType: 'user',
      targetId: String(member.id),
      result: 'success',
      ipAddress: '127.0.0.1',
      userAgent: 'test-agent',
      metadataJson: '{"field":"password"}',
      createdAt: '2026-04-04T00:01:00.000Z',
    });

    const logs = authService.listAuditLogs({ limit: 10 });
    assert.equal(logs.length, 2);
    assert.equal(logs[0].id, 'audit-new');
    assert.deepEqual(logs[0].metadata, { field: 'password' });
    assert.equal(logs[1].id, 'audit-old');
    assert.deepEqual(logs[1].metadata, { cwd: '/tmp/project' });
    assert.equal(logs[0].username, 'member');
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
