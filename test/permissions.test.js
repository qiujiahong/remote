const test = require('node:test');
const assert = require('node:assert/strict');
const {
  defaultPermissionsForRole,
  defaultTerminalAccessPermissions,
  fullTerminalAccessPermissions,
  normalizePermissions,
  normalizeTerminalAccessPermissions,
  parsePermissionsJson,
  parseTerminalAccessJson,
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

test('terminal access defaults to all disabled and keeps explicit overrides', () => {
  const defaults = defaultTerminalAccessPermissions();
  assert.equal(Object.values(defaults).some(Boolean), false);

  const permissions = normalizeTerminalAccessPermissions({
    'files.view': true,
    'terminal.connect': true,
  });
  assert.equal(permissions['terminal.connect'], true);
  assert.equal(permissions['files.view'], true);
  assert.equal(permissions['files.delete'], false);
});

test('terminal access JSON falls back safely and owner access enables all scoped permissions', () => {
  const parsed = parseTerminalAccessJson('not-json');
  assert.equal(parsed['terminal.connect'], false);
  assert.equal(parsed['files.view'], false);

  const ownerPermissions = fullTerminalAccessPermissions();
  assert.equal(Object.values(ownerPermissions).every(Boolean), true);
});
