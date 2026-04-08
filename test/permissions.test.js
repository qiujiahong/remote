const test = require('node:test');
const assert = require('node:assert/strict');
const {
  defaultPermissionsForRole,
  normalizePermissions,
  normalizeTerminalAccessPermissions,
  parseTerminalAccessJson,
  stringifyTerminalAccessPermissions,
} = require('../src/permissions');

test('admin permissions are always normalized to full access', () => {
  const normalized = normalizePermissions({
    'terminal.create': false,
    'terminal.connect': false,
    'system.manageUsers': false,
  }, 'admin');

  assert.equal(Object.values(normalized).every(Boolean), true);
});

test('member default permissions match the current role matrix', () => {
  assert.deepEqual(defaultPermissionsForRole('member'), {
    'audit.view': false,
    'permissions.edit': false,
    'permissions.view': false,
    'profile.edit': true,
    'profile.view': true,
    'roles.create': false,
    'roles.edit': false,
    'roles.view': false,
    'system.overview.view': true,
    'system.settings.view': false,
    'terminal.create': true,
    'users.create': false,
    'users.edit': false,
    'users.view': false,
    'workspace.sessions.view': true,
  });
});

test('legacy permission aliases are migrated into the new role matrix', () => {
  const normalized = normalizePermissions({
    'system.managePermissions': true,
    'system.manageUsers': true,
    'system.viewAudit': true,
    'terminal.create': true,
  });

  assert.equal(normalized['users.view'], true);
  assert.equal(normalized['users.edit'], true);
  assert.equal(normalized['users.create'], true);
  assert.equal(normalized['roles.view'], true);
  assert.equal(normalized['roles.edit'], true);
  assert.equal(normalized['roles.create'], true);
  assert.equal(normalized['permissions.view'], true);
  assert.equal(normalized['permissions.edit'], true);
  assert.equal(normalized['audit.view'], true);
});

test('legacy terminal restart and close grants are merged into lifecycle access', () => {
  const normalized = normalizeTerminalAccessPermissions({
    'terminal.restart': true,
    'terminal.close': false,
    'terminal.connect': true,
  });

  assert.equal(normalized['terminal.connect'], true);
  assert.equal(normalized['terminal.lifecycle'], true);
});

test('terminal access serialization persists the merged lifecycle key', () => {
  const serialized = stringifyTerminalAccessPermissions({
    'terminal.close': true,
    'terminal.connect': true,
  });
  const parsed = JSON.parse(serialized);

  assert.equal(parsed['terminal.connect'], true);
  assert.equal(parsed['terminal.lifecycle'], true);
  assert.equal(Object.hasOwn(parsed, 'terminal.restart'), false);
  assert.equal(Object.hasOwn(parsed, 'terminal.close'), false);
  assert.equal(parseTerminalAccessJson(serialized)['terminal.lifecycle'], true);
});
