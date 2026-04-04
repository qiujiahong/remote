const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { inspectWorkspaceRuntime } = require('../src/workspace-sandbox');

function createRuntimeDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rda-workspace-runtime-'));
}

function writeProfile(runtimeDir, sessionId, contents) {
  const profilePath = path.join(runtimeDir, 'workspace-sandbox', sessionId, 'profile.sb');
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  fs.writeFileSync(profilePath, contents, 'utf8');
}

test('workspace runtime marks current sandbox profiles as healthy', (t) => {
  const runtimeDir = createRuntimeDir();
  t.after(() => fs.rmSync(runtimeDir, { recursive: true, force: true }));
  writeProfile(runtimeDir, 'session-current', '(system-network)\n(path-ancestors "/bin")\n');

  const result = inspectWorkspaceRuntime({
    config: { runtimeDir },
    runtimeMode: 'workspace',
    sandboxStatus: { available: true },
    sessionId: 'session-current',
  });

  assert.equal(result.sandboxVersion, 'current');
  assert.equal(result.requiresRestart, false);
});

test('workspace runtime marks legacy sandbox profiles for restart', (t) => {
  const runtimeDir = createRuntimeDir();
  t.after(() => fs.rmSync(runtimeDir, { recursive: true, force: true }));
  writeProfile(runtimeDir, 'session-legacy', '(allow network*)\n');

  const result = inspectWorkspaceRuntime({
    config: { runtimeDir },
    runtimeMode: 'workspace',
    sandboxStatus: { available: true },
    sessionId: 'session-legacy',
  });

  assert.equal(result.sandboxVersion, 'legacy');
  assert.equal(result.requiresRestart, true);
});

test('tooling runtime without sandbox profile does not require restart', (t) => {
  const runtimeDir = createRuntimeDir();
  t.after(() => fs.rmSync(runtimeDir, { recursive: true, force: true }));

  const result = inspectWorkspaceRuntime({
    config: { runtimeDir },
    runtimeMode: 'tooling',
    sandboxStatus: { available: true },
    sessionId: 'session-tooling',
  });

  assert.equal(result.sandboxVersion, 'tooling');
  assert.equal(result.requiresRestart, false);
});

test('tooling runtime with leftover workspace profile requires restart', (t) => {
  const runtimeDir = createRuntimeDir();
  t.after(() => fs.rmSync(runtimeDir, { recursive: true, force: true }));
  writeProfile(runtimeDir, 'session-stale', '(system-network)\n(path-ancestors "/bin")\n');

  const result = inspectWorkspaceRuntime({
    config: { runtimeDir },
    runtimeMode: 'tooling',
    sandboxStatus: { available: true },
    sessionId: 'session-stale',
  });

  assert.equal(result.sandboxVersion, 'stale-workspace');
  assert.equal(result.requiresRestart, true);
});
