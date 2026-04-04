const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePermissions } = require('../src/permissions');

test('admin permissions are always normalized to full access', () => {
  const normalized = normalizePermissions({
    'terminal.create': false,
    'terminal.connect': false,
    'system.manageUsers': false,
  }, 'admin');

  assert.equal(Object.values(normalized).every(Boolean), true);
});
