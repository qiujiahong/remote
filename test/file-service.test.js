const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FileService } = require('../src/file-service');
const { resolveWorkspaceRoot } = require('../src/workspace-paths');

function createServiceFixture() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rda-file-service-'));
  const workspaceRoot = path.join(baseDir, 'workspace');
  fs.mkdirSync(path.join(workspaceRoot, 'subdir'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, '.rda-session-internal', 'session-1', 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(workspaceRoot, 'hello.txt'), 'hello');

  const session = {
    id: 'session-1',
    cwd: workspaceRoot,
    ownerUserId: 'user-1',
    status: 'RUNNING',
  };

  const fileService = new FileService({
    authService: {
      writeAuditLog: () => {},
    },
    config: {
      defaultWorkdir: workspaceRoot,
      runtimeDir: baseDir,
    },
    sessionManager: {
      assertSessionPermission: (userId, sessionId, permissionKey) => {
        assert.equal(userId, 'user-1');
        assert.equal(sessionId, 'session-1');
        assert.match(permissionKey, /^files\./);
        return session;
      },
      reconcileSessionState: (value) => value,
    },
  });

  return {
    fileService,
    session,
    workspaceRoot,
  };
}

test('listDirectory is scoped to the bound terminal workspace root', () => {
  const fixture = createServiceFixture();
  const normalizedRoot = resolveWorkspaceRoot(fixture.workspaceRoot);

  const result = fixture.fileService.listDirectory({
    context: {},
    sessionId: fixture.session.id,
    targetPath: '',
    userId: fixture.session.ownerUserId,
  });

  assert.equal(result.currentPath, normalizedRoot);
  assert.equal(result.parentPath, null);
  assert.equal(result.rootPath, normalizedRoot);
  assert.deepEqual(
    result.entries.map((entry) => entry.name),
    ['subdir', 'hello.txt'],
  );
});

test('file operations reject paths outside the terminal workspace root', () => {
  const fixture = createServiceFixture();
  const outsideFile = path.join(path.dirname(fixture.workspaceRoot), 'outside.txt');
  fs.writeFileSync(outsideFile, 'outside');

  assert.throws(() => fixture.fileService.getDownloadFile({
    context: {},
    sessionId: fixture.session.id,
    targetPath: outsideFile,
    userId: fixture.session.ownerUserId,
  }), {
    code: 'WORKSPACE_PATH_FORBIDDEN',
  });
});

test('workspace root itself cannot be deleted', () => {
  const fixture = createServiceFixture();

  assert.throws(() => fixture.fileService.deleteEntry({
    context: {},
    sessionId: fixture.session.id,
    targetPath: fixture.workspaceRoot,
    userId: fixture.session.ownerUserId,
  }), {
    code: 'FILE_DELETE_ROOT_FORBIDDEN',
  });
});

test('workspace internal sandbox directory is hidden from the file browser root view', () => {
  const fixture = createServiceFixture();

  const result = fixture.fileService.listDirectory({
    context: {},
    sessionId: fixture.session.id,
    targetPath: fixture.workspaceRoot,
    userId: fixture.session.ownerUserId,
  });

  assert.equal(result.entries.some((entry) => entry.name === '.rda-session-internal'), false);
});

test('directory downloads are packaged as tar.gz archives and can be cleaned up', () => {
  const fixture = createServiceFixture();

  const result = fixture.fileService.getDownloadFile({
    context: {},
    sessionId: fixture.session.id,
    targetPath: path.join(fixture.workspaceRoot, 'subdir'),
    userId: fixture.session.ownerUserId,
  });

  assert.equal(result.fileName, 'subdir.tar.gz');
  assert.equal(fs.existsSync(result.filePath), true);
  assert.equal(result.size > 0, true);
  result.cleanup?.();
  assert.equal(fs.existsSync(result.filePath), false);
});
