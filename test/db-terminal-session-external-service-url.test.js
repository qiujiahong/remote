const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { AppDatabase } = require('../src/db');

test('terminal session external service url persists on create and update', () => {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-db-terminal-external-url-'));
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
      id: 'session-external-url',
      ownerUserId: 1,
      displayName: 'external-url-demo',
      status: 'DETACHED',
      cwd: runtimeDir,
      shell: '/bin/zsh',
      runtimeMode: 'tooling',
      startupCommand: '',
      externalServiceUrl: 'https://demo.example.com/workspace',
      proxyPath: '',
      proxyPort: null,
      platform: 'darwin',
      tmuxSessionName: 'rda-session-external-url',
      createdAt: '2026-04-05T09:30:00.000Z',
    });

    assert.equal(
      db.getTerminalSessionById('session-external-url')?.externalServiceUrl,
      'https://demo.example.com/workspace',
    );

    db.updateTerminalSessionState('session-external-url', {
      externalServiceUrl: 'https://demo.example.com/app',
    });

    assert.equal(
      db.getTerminalSessionById('session-external-url')?.externalServiceUrl,
      'https://demo.example.com/app',
    );
  } finally {
    fs.rmSync(runtimeDir, { force: true, recursive: true });
  }
});
