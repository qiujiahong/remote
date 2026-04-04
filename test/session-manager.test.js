const test = require('node:test');
const assert = require('node:assert/strict');
const { TerminalSessionManager } = require('../src/session-manager');

function createSessionManagerFixture() {
  const sessions = new Map([
    ['owned-1', {
      id: 'owned-1',
      ownerUserId: 2,
      displayName: 'owned',
      status: 'DETACHED',
      cwd: '/tmp/owned',
      shell: '/bin/zsh',
      startupCommand: '',
      platform: 'darwin',
      tmuxSessionName: 'rda-owned-1',
      createdAt: '2026-04-04T00:00:00.000Z',
      activeConnectionCount: 0,
    }],
    ['shared-1', {
      id: 'shared-1',
      ownerUserId: 1,
      displayName: 'shared',
      status: 'DETACHED',
      cwd: '/tmp/shared',
      shell: '/bin/zsh',
      startupCommand: '',
      platform: 'darwin',
      tmuxSessionName: 'rda-shared-1',
      createdAt: '2026-04-04T00:01:00.000Z',
      activeConnectionCount: 0,
    }],
  ]);

  const grants = new Map([
    ['shared-1:2', {
      terminalSessionId: 'shared-1',
      userId: 2,
      permissionsJson: JSON.stringify({
        'files.view': true,
      }),
      createdAt: '2026-04-04T00:01:30.000Z',
      updatedAt: '2026-04-04T00:01:30.000Z',
    }],
  ]);

  return new TerminalSessionManager({
    authService: {
      writeAuditLog: () => {},
    },
    config: {
      defaultShell: '/bin/zsh',
      defaultWorkdir: '/tmp',
      maxTerminalSessionsPerUser: 10,
    },
    db: {
      getTerminalAccessGrant: (sessionId, userId) => grants.get(`${sessionId}:${userId}`),
      getTerminalSessionById: (id) => sessions.get(id),
      listTerminalAccessGrantsForUser: (userId) => [...grants.values()].filter((grant) => grant.userId === userId),
      listTerminalSessionsForUser: (userId) => [...sessions.values()].filter((session) => session.ownerUserId === userId),
    },
    logger: {
      warn: () => {},
    },
    tmuxAdapter: {
      hasSession: () => true,
    },
  });
}

test('listSessions includes owned sessions and shared sessions with terminal access grants', () => {
  const sessionManager = createSessionManagerFixture();
  const result = sessionManager.listSessions(2);

  assert.deepEqual(result.map((session) => session.id), ['shared-1', 'owned-1']);
  assert.equal(result.find((session) => session.id === 'owned-1')?.access?.isOwner, true);
  assert.equal(result.find((session) => session.id === 'shared-1')?.access?.permissions?.['files.view'], true);
});

test('assertSessionPermission rejects actions not granted on a shared terminal', () => {
  const sessionManager = createSessionManagerFixture();

  assert.throws(() => sessionManager.assertSessionPermission(2, 'shared-1', 'terminal.connect'), {
    code: 'PERMISSION_DENIED',
  });
  assert.equal(sessionManager.assertSessionPermission(2, 'shared-1', 'files.view').id, 'shared-1');
});
