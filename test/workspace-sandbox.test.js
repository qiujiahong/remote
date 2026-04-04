const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildBashRc,
  buildFishRc,
  buildLauncherScript,
  buildZshRc,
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
});

test('sandbox profile enables system network helpers for CLI tooling', () => {
  const { buildSandboxProfile } = require('../src/workspace-sandbox');
  const profile = buildSandboxProfile({
    shellPath: '/bin/zsh',
    workspaceRoot: '/tmp/workspace',
  });
  assert.match(profile, /\(system-network\)/);
});
