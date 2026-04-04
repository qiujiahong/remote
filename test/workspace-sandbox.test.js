const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  buildBashRc,
  buildFishRc,
  buildLauncherScript,
  buildZshRc,
  prepareWorkspaceSandbox,
} = require('../src/workspace-sandbox');

test('zsh workspace rc guards cd-like commands at the workspace boundary', () => {
  const rc = buildZshRc('/tmp/workspace');
  assert.match(rc, /cd: workspace root boundary reached/);
  assert.match(rc, /pushd: workspace root boundary reached/);
  assert.match(rc, /popd: workspace root boundary reached/);
  assert.match(rc, /builtin cd -- "\$RDA_WORKSPACE_ROOT_ABS"/);
  assert.match(rc, /zmodload zsh\/complist/);
  assert.match(rc, /bindkey '\^\[\[A' up-line-or-history/);
  assert.match(rc, /bindkey '\^\[\[OA' up-line-or-history/);
  assert.match(rc, /bindkey '\^I' expand-or-complete/);
  assert.match(rc, /bindkey '\^\[\[Z' reverse-menu-complete/);
});

test('bash workspace rc guards cd-like commands at the workspace boundary', () => {
  const rc = buildBashRc('/tmp/workspace');
  assert.match(rc, /cd: workspace root boundary reached/);
  assert.match(rc, /pushd: workspace root boundary reached/);
  assert.match(rc, /popd: workspace root boundary reached/);
  assert.match(rc, /builtin cd -- "\$RDA_WORKSPACE_ROOT_ABS"/);
  assert.match(rc, /bind '"\\e\[A": previous-history'/);
  assert.match(rc, /bind '"\\eOA": previous-history'/);
});

test('fish workspace rc guards cd-like commands at the workspace boundary', () => {
  const rc = buildFishRc('/tmp/workspace');
  assert.match(rc, /cd: workspace root boundary reached/);
  assert.match(rc, /pushd: workspace root boundary reached/);
  assert.match(rc, /popd: workspace root boundary reached/);
  assert.match(rc, /builtin cd -- "\$RDA_WORKSPACE_ROOT_ABS"/);
  assert.match(rc, /bind \\e\\\[A up-or-search/);
  assert.match(rc, /bind \\eOA up-or-search/);
});

test('launcher script wires shell rc files into sandboxed shells', () => {
  const script = buildLauncherScript();
  assert.match(script, /RDA_WORKSPACE_BASH_RC/);
  assert.match(script, /RDA_WORKSPACE_ZDOTDIR/);
  assert.match(script, /NO_GLOBAL_RCS/);
  assert.match(script, /--rcfile "\$RDA_WORKSPACE_BASH_RC" -i/);
  assert.match(script, /export LANG="\$\{LANG:-en_US\.UTF-8\}"/);
  assert.match(script, /export LC_CTYPE="\$\{LC_CTYPE:-\$LANG\}"/);
});

test('sandbox profile enables system network helpers for CLI tooling', () => {
  const { buildSandboxProfile } = require('../src/workspace-sandbox');
  const profile = buildSandboxProfile({
    shellPath: '/bin/zsh',
    workspaceRoot: '/tmp/workspace',
  });
  assert.match(profile, /\(system-network\)/);
});

test('prepareWorkspaceSandbox injects UTF-8 locale environment for shells', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-workspace-locale-'));
  const runtimeDir = path.join(root, 'runtime');
  const workspaceRoot = path.join(root, 'workspace');
  fs.mkdirSync(workspaceRoot, { recursive: true });

  try {
    const sandbox = prepareWorkspaceSandbox({
      config: {
        runtimeDir,
        terminalLocale: 'en_US.UTF-8',
        workspaceSandboxBinary: '/usr/bin/false',
        workspaceSandboxEnabled: false,
      },
      runtimeMode: 'tooling',
      sessionId: 'session-locale',
      shellPath: '/bin/zsh',
      workspaceRoot,
    });

    assert.equal(sandbox.environment.LANG, 'en_US.UTF-8');
    assert.equal(sandbox.environment.LC_CTYPE, 'en_US.UTF-8');
  } finally {
    fs.rmSync(root, { force: true, recursive: true });
  }
});
