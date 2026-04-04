const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AppDatabase } = require('../src/db');

function createDatabaseFixture() {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-user-'));
  const config = {
    adminPassword: 'changeme123!',
    adminUsername: 'admin',
    databasePath: path.join(runtimeDir, 'app.sqlite'),
  };
  const logger = { warn: () => {} };
  const db = new AppDatabase(config, logger);
  db.initialize();
  return { db, runtimeDir };
}

test('updateUser normalizes boolean fields for SQLite writes', () => {
  const { db, runtimeDir } = createDatabaseFixture();
  try {
    const created = db.createUser({
      createdAt: '2026-04-04T00:00:00.000Z',
      mustChangePassword: true,
      passwordHash: 'hash',
      permissionsJson: '{}',
      role: 'member',
      updatedAt: '2026-04-04T00:00:00.000Z',
      username: 'member',
    });

    const updated = db.updateUser(created.id, {
      mustChangePassword: false,
      updatedAt: '2026-04-04T00:01:00.000Z',
    });

    assert.equal(updated.mustChangePassword, 0);
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
