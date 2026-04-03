const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parentPathFor,
  resolveWorkspacePath,
  resolveWorkspaceRoot,
  samePath,
} = require('../src/workspace-paths');

function makeTempWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rda-workspace-paths-'));
}

test('resolveWorkspacePath keeps paths inside workspace root', () => {
  const baseDir = makeTempWorkspace();
  const workspaceRoot = path.join(baseDir, 'workspace');
  const nestedDir = path.join(workspaceRoot, 'nested');
  fs.mkdirSync(nestedDir, { recursive: true });

  const resolved = resolveWorkspacePath('nested', workspaceRoot);

  assert.equal(resolved, path.join(resolveWorkspaceRoot(workspaceRoot), 'nested'));
});

test('resolveWorkspacePath rejects paths outside workspace root', () => {
  const baseDir = makeTempWorkspace();
  const workspaceRoot = path.join(baseDir, 'workspace');
  const outsideDir = path.join(baseDir, 'outside');
  fs.mkdirSync(workspaceRoot, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });

  assert.throws(() => resolveWorkspacePath('../outside', workspaceRoot), {
    code: 'WORKSPACE_PATH_FORBIDDEN',
  });
  assert.throws(() => resolveWorkspacePath(outsideDir, workspaceRoot), {
    code: 'WORKSPACE_PATH_FORBIDDEN',
  });
});

test('resolveWorkspacePath rejects symlink escapes', () => {
  const baseDir = makeTempWorkspace();
  const workspaceRoot = path.join(baseDir, 'workspace');
  const outsideDir = path.join(baseDir, 'outside');
  const linkPath = path.join(workspaceRoot, 'escape-link');
  fs.mkdirSync(workspaceRoot, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });
  fs.symlinkSync(outsideDir, linkPath);

  assert.throws(() => resolveWorkspacePath(linkPath, workspaceRoot), {
    code: 'WORKSPACE_PATH_FORBIDDEN',
  });
});

test('parentPathFor stops at the workspace root', () => {
  const baseDir = makeTempWorkspace();
  const workspaceRoot = path.join(baseDir, 'workspace');
  const nestedDir = path.join(workspaceRoot, 'nested', 'child');
  fs.mkdirSync(nestedDir, { recursive: true });
  const normalizedRoot = resolveWorkspaceRoot(workspaceRoot);

  assert.equal(resolveWorkspaceRoot(workspaceRoot), normalizedRoot);
  assert.equal(parentPathFor(workspaceRoot, workspaceRoot), null);
  assert.equal(
    samePath(parentPathFor(nestedDir, workspaceRoot), path.join(normalizedRoot, 'nested')),
    true,
  );
});
