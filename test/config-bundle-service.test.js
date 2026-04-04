const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeBundle, projectImportedCwd } = require('../src/config-bundle-service');

test('projectImportedCwd remaps imported paths into the current system workdir root', () => {
  const mapped = projectImportedCwd({
    currentRoot: '/Users/jgdt/Desktop/codes',
    importedCwd: '/tmp/old-root/project-a/service',
    importedRoot: '/tmp/old-root',
  });

  assert.equal(mapped, '/Users/jgdt/Desktop/codes/project-a/service');
});

test('normalizeBundle keeps imported roles and sessions in stable shape', () => {
  const bundle = normalizeBundle({
    roles: [
      { key: 'developer', label: '开发成员', permissions: { 'terminal.create': true } },
    ],
    sessions: [
      {
        cwd: '/Users/example/project',
        displayName: 'project-a',
        serviceProxies: [
          { proxyPath: '/hello', proxyPort: 9001 },
          { proxyPath: '/world', proxyPort: 9002 },
        ],
        shell: '/bin/zsh',
        startupCommand: 'npm run dev',
      },
    ],
    settings: {
      publicUrlPrefix: 'https://dev.example.com',
      serviceProxies: [
        { proxyPath: '/dagent', targetUrl: 'http://localhost:10003/dagent' },
      ],
      systemWorkdirRoot: '/Users/example',
    },
  });

  assert.equal(bundle.roles[0].key, 'developer');
  assert.equal(bundle.roles[0].label, '开发成员');
  assert.equal(bundle.sessions[0].displayName, 'project-a');
  assert.equal(bundle.sessions[0].proxyPort, 9001);
  assert.deepEqual(bundle.sessions[0].serviceProxies, [
    { proxyPath: '/hello', proxyPort: 9001 },
    { proxyPath: '/world', proxyPort: 9002 },
  ]);
  assert.equal(bundle.settings.publicUrlPrefix, 'https://dev.example.com');
  assert.deepEqual(bundle.settings.serviceProxies, [
    { proxyPath: '/dagent', targetUrl: 'http://localhost:10003/dagent' },
  ]);
});
