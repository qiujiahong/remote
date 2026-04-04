const test = require('node:test');
const assert = require('node:assert/strict');
const { joinBasePath, stripBasePath } = require('../src/http-utils');

test('joinBasePath prefixes application paths without duplicating slashes', () => {
  assert.equal(joinBasePath('/remote', '/api/me'), '/remote/api/me');
  assert.equal(joinBasePath('/remote/', 'vendor/xterm.js'), '/remote/vendor/xterm.js');
  assert.equal(joinBasePath('', '/api/me'), '/api/me');
});

test('stripBasePath normalizes prefixed routes and rejects foreign paths', () => {
  assert.equal(stripBasePath('/remote', '/remote'), '/');
  assert.equal(stripBasePath('/remote/api/me', '/remote'), '/api/me');
  assert.equal(stripBasePath('/api/me', ''), '/api/me');
  assert.equal(stripBasePath('/other/api/me', '/remote'), null);
});
