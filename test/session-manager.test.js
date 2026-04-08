const test = require('node:test');
const assert = require('node:assert/strict');
const { TerminalSessionManager } = require('../src/session-manager');

function createSessionManagerFixture({
  sharedPermissions = { 'files.view': true },
  viewerPermissions = { 'workspace.sessions.view': true },
} = {}) {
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
    ['shared-1:member', {
      terminalSessionId: 'shared-1',
      roleKey: 'member',
      permissionsJson: JSON.stringify(sharedPermissions),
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
      getRoleByKey: (roleKey) => (roleKey === 'member' ? { key: 'member', label: '成员' } : undefined),
      getTerminalSessionById: (id) => sessions.get(id),
      getUserById: (id) => (id === 2
        ? {
          id: 2,
          permissions: viewerPermissions,
          role: 'member',
          roleKeysJson: JSON.stringify(['member']),
        }
        : { id: 1, role: 'admin', roleKeysJson: JSON.stringify(['admin']) }),
      listAllTerminalSessions: () => [...sessions.values()],
      listTerminalRoleAccessGrantsForRole: (roleKey) => [...grants.values()].filter((grant) => grant.roleKey === roleKey),
      listTerminalSessionsForUser: (userId) => [...sessions.values()].filter((session) => session.ownerUserId === userId),
      listTerminalRoleAccessGrantsForRoles: (roleKeys) => [...grants.values()].filter((grant) => roleKeys.includes(grant.roleKey)),
      listTerminalRoleAccessGrantsForSessionAndRoles: (sessionId, roleKeys) => [...grants.values()].filter((grant) => grant.terminalSessionId === sessionId && roleKeys.includes(grant.roleKey)),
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

test('listSessionsForPermissionConfig reads role-based terminal grants', () => {
  const sessionManager = createSessionManagerFixture();
  const result = sessionManager.listSessionsForPermissionConfig('member');

  assert.deepEqual(result.map((session) => session.id), ['shared-1', 'owned-1']);
  assert.equal(result.find((session) => session.id === 'shared-1')?.access?.permissions?.['files.view'], true);
  assert.equal(result.find((session) => session.id === 'owned-1')?.access?.permissions?.['files.view'], false);
});

test('getCurrentWorkingDirectory allows shared file-mode access without terminal connect permission', () => {
  const sessionManager = createSessionManagerFixture();
  const result = sessionManager.getCurrentWorkingDirectory({ userId: 2, sessionId: 'shared-1' });

  assert.equal(result.sessionId, 'shared-1');
  assert.equal(result.rootPath, '/tmp/shared');
  assert.equal(result.currentPath, '/tmp/shared');
});

test('listSessions exposes merged lifecycle permission from legacy restart grants', () => {
  const sessionManager = createSessionManagerFixture({
    sharedPermissions: {
      'terminal.restart': true,
    },
  });
  const result = sessionManager.listSessions(2);

  assert.equal(result.find((session) => session.id === 'shared-1')?.access?.permissions?.['terminal.lifecycle'], true);
});

test('assertSessionPermission accepts merged lifecycle permission on shared terminals', () => {
  const sessionManager = createSessionManagerFixture({
    sharedPermissions: {
      'terminal.close': true,
    },
  });

  assert.equal(sessionManager.assertSessionPermission(2, 'shared-1', 'terminal.lifecycle').id, 'shared-1');
});

test('listSessions rejects when workspace session view permission is missing', () => {
  const sessionManager = createSessionManagerFixture({
    viewerPermissions: {
      'workspace.sessions.view': false,
    },
  });

  assert.throws(() => sessionManager.listSessions(2), {
    code: 'PERMISSION_DENIED',
  });
});

test('assertSessionPermission rejects even granted session ACL without workspace session view permission', () => {
  const sessionManager = createSessionManagerFixture({
    sharedPermissions: {
      'terminal.connect': true,
      'files.view': true,
    },
    viewerPermissions: {
      'workspace.sessions.view': false,
    },
  });

  assert.throws(() => sessionManager.assertSessionPermission(2, 'shared-1', 'files.view'), {
    code: 'PERMISSION_DENIED',
  });
});
