const test = require('node:test');
const assert = require('node:assert/strict');
const {
  defaultPermissionsForRole,
  normalizePermissions,
  parsePermissionsJson,
} = require('../src/permissions');

test('admin role defaults to all permissions enabled', () => {
  const permissions = defaultPermissionsForRole('admin');
  assert.equal(Object.values(permissions).every(Boolean), true);
});

test('member role keeps explicit overrides while filling missing permissions', () => {
  const permissions = normalizePermissions({
    'files.delete': true,
    'terminal.editor': false,
  }, 'member');

  assert.equal(permissions['files.delete'], true);
  assert.equal(permissions['terminal.editor'], false);
  assert.equal(permissions['terminal.connect'], true);
  assert.equal(permissions['system.manageUsers'], false);
});

test('parsePermissionsJson falls back to role defaults on invalid JSON', () => {
  const permissions = parsePermissionsJson('not-json', 'member');
  assert.equal(permissions['terminal.create'], true);
  assert.equal(permissions['system.managePermissions'], false);
});
