const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeServiceProxies,
  parseServiceProxyTarget,
} = require('../src/service-proxy-config');

test('normalizeServiceProxies keeps multiple system proxies in stable shape', () => {
  assert.deepEqual(normalizeServiceProxies([
    { proxyPath: 'dagent', targetUrl: 'http://localhost:10003/dagent/' },
    { proxyPath: '/dagent-apis/', targetUrl: 'https://127.0.0.1:8443/dagent-apis//' },
  ]), [
    { proxyPath: '/dagent', targetUrl: 'http://localhost:10003/dagent' },
    { proxyPath: '/dagent-apis', targetUrl: 'https://127.0.0.1:8443/dagent-apis' },
  ]);
});

test('parseServiceProxyTarget extracts authority and upstream base path', () => {
  assert.deepEqual(parseServiceProxyTarget('http://localhost:10003/dagent/'), {
    authority: 'localhost:10003',
    host: 'localhost',
    pathname: '/dagent',
    port: 10003,
    protocol: 'http:',
    targetUrl: 'http://localhost:10003/dagent',
  });
});
