const test = require('node:test');
const assert = require('node:assert/strict');
const { collapseProxyBasePath, joinBasePath, matchesBasePathRoute, stripBasePath } = require('../src/http-utils');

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

test('matchesBasePathRoute only matches routes under the configured base path', () => {
  assert.equal(matchesBasePathRoute('/remote/healthz', '/remote', '/healthz'), true);
  assert.equal(matchesBasePathRoute('/remote/readyz', '/remote', '/readyz'), true);
  assert.equal(matchesBasePathRoute('/healthz', '/remote', '/healthz'), false);
  assert.equal(matchesBasePathRoute('/readyz', '/remote', '/readyz'), false);
  assert.equal(matchesBasePathRoute('/healthz', '', '/healthz'), true);
});

test('collapseProxyBasePath strips proxy prefixes from self-targeted base-path aliases only', () => {
  assert.equal(collapseProxyBasePath('/dagent/remote', '/dagent', '/remote'), '/remote');
  assert.equal(collapseProxyBasePath('/dagent/remote/', '/dagent', '/remote'), '/remote/');
  assert.equal(collapseProxyBasePath('/dagent/remote/api/me', '/dagent', '/remote'), '/remote/api/me');
  assert.equal(collapseProxyBasePath('/dagent-apis/remote/api/me', '/dagent-apis', '/remote'), '/remote/api/me');
  assert.equal(collapseProxyBasePath('/remote/api/me', '/dagent', '/remote'), null);
  assert.equal(collapseProxyBasePath('/dagent/api/me', '/dagent', '/remote'), null);
  assert.equal(collapseProxyBasePath('/dagent-api/remote', '/dagent', '/remote'), null);
});
