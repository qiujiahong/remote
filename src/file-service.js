const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parentPathFor,
  resolveWorkspacePath,
  resolveWorkspaceRoot,
  samePath,
} = require('./workspace-paths');

class FileService {
  constructor({ authService, config, sessionManager }) {
    this.authService = authService;
    this.config = config;
    this.sessionManager = sessionManager;
  }

  listDirectory({ userId, sessionId, targetPath, context }) {
    const session = this.assertSession(userId, sessionId, 'files.view');
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const directoryPath = resolveWorkspacePath(targetPath, workspaceRoot);
    const stat = readStat(directoryPath);
    if (!stat.isDirectory()) {
      const error = new Error('Target path is not a directory');
      error.statusCode = 400;
      error.code = 'FILE_PATH_NOT_DIRECTORY';
      throw error;
    }

    const entries = fs.readdirSync(directoryPath, { withFileTypes: true })
      .filter((entry) => !(samePath(directoryPath, workspaceRoot) && entry.name === '.rda-session-internal'))
      .map((entry) => {
        const entryPath = path.join(directoryPath, entry.name);
        const entryStat = safeStat(entryPath);
        const type = entry.isDirectory() ? 'directory' : 'file';
        return {
          name: entry.name,
          path: entryPath,
          type,
          size: entryStat?.isFile() ? entryStat.size : null,
          modifiedAt: entryStat?.mtime?.toISOString() || null,
        };
      })
      .sort(compareEntries);

    this.writeAuditLog({
      context,
      eventType: 'file.browser.listed',
      metadata: {
        path: directoryPath,
        entryCount: entries.length,
        sessionId: session.id,
      },
      targetId: directoryPath,
      userId,
    });

    return {
      currentPath: directoryPath,
      parentPath: parentPathFor(directoryPath, workspaceRoot),
      rootPath: workspaceRoot,
      entries,
    };
  }

  uploadFile({ userId, sessionId, directoryPath, fileName, content, context }) {
    const session = this.assertSession(userId, sessionId, 'files.upload');
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const targetDirectory = resolveWorkspacePath(directoryPath, workspaceRoot);
    const directoryStat = readStat(targetDirectory);
    if (!directoryStat.isDirectory()) {
      const error = new Error('Upload target must be a directory');
      error.statusCode = 400;
      error.code = 'UPLOAD_TARGET_NOT_DIRECTORY';
      throw error;
    }

    const safeName = sanitizeFileName(fileName);
    if (!safeName) {
      const error = new Error('File name is required');
      error.statusCode = 400;
      error.code = 'UPLOAD_NAME_REQUIRED';
      throw error;
    }

    const targetPath = path.join(targetDirectory, safeName);
    resolveWorkspacePath(targetPath, workspaceRoot);
    fs.writeFileSync(targetPath, content);
    const stat = fs.statSync(targetPath);

    this.writeAuditLog({
      context,
      eventType: 'file.uploaded',
      metadata: {
        directoryPath: targetDirectory,
        fileName: safeName,
        sessionId: session.id,
        size: stat.size,
      },
      targetId: targetPath,
      userId,
    });

    return {
      file: {
        name: safeName,
        path: targetPath,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      },
    };
  }

  getDownloadFile({ userId, sessionId, targetPath, context }) {
    const session = this.assertSession(userId, sessionId, 'files.download');
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const filePath = resolveWorkspacePath(targetPath, workspaceRoot);
    const stat = readStat(filePath);
    const download = stat.isDirectory()
      ? buildArchiveDownload(filePath, this.config.runtimeDir)
      : stat.isFile()
        ? {
          cleanup: null,
          fileName: path.basename(filePath),
          filePath,
          size: stat.size,
        }
        : null;
    if (!download) {
      const error = new Error('Target path must be a file or directory');
      error.statusCode = 400;
      error.code = 'DOWNLOAD_TARGET_INVALID';
      throw error;
    }

    this.writeAuditLog({
      context,
      eventType: 'file.downloaded',
      metadata: {
        archive: stat.isDirectory(),
        sessionId: session.id,
        size: download.size,
      },
      targetId: filePath,
      userId,
    });

    return download;
  }

  renameEntry({ userId, sessionId, targetPath, nextName, context }) {
    const session = this.assertSession(userId, sessionId, 'files.rename');
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const entryPath = resolveWorkspacePath(targetPath, workspaceRoot);
    readStat(entryPath);
    if (samePath(entryPath, workspaceRoot)) {
      const error = new Error('Workspace root cannot be renamed');
      error.statusCode = 400;
      error.code = 'FILE_RENAME_ROOT_FORBIDDEN';
      throw error;
    }

    const safeName = sanitizeFileName(nextName);
    if (!safeName) {
      const error = new Error('New name is required');
      error.statusCode = 400;
      error.code = 'FILE_RENAME_REQUIRED';
      throw error;
    }

    const nextPath = path.join(path.dirname(entryPath), safeName);
    resolveWorkspacePath(nextPath, workspaceRoot);
    if (!samePath(nextPath, entryPath) && fs.existsSync(nextPath)) {
      const error = new Error('Target name already exists');
      error.statusCode = 409;
      error.code = 'FILE_RENAME_CONFLICT';
      throw error;
    }
    fs.renameSync(entryPath, nextPath);

    this.writeAuditLog({
      context,
      eventType: 'file.renamed',
      metadata: {
        from: entryPath,
        sessionId: session.id,
        to: nextPath,
      },
      targetId: nextPath,
      userId,
    });

    return {
      path: nextPath,
    };
  }

  deleteEntry({ userId, sessionId, targetPath, context }) {
    const session = this.assertSession(userId, sessionId, 'files.delete');
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const entryPath = resolveWorkspacePath(targetPath, workspaceRoot);
    if (samePath(entryPath, workspaceRoot)) {
      const error = new Error('Workspace root cannot be deleted');
      error.statusCode = 400;
      error.code = 'FILE_DELETE_ROOT_FORBIDDEN';
      throw error;
    }

    const stat = readStat(entryPath);

    if (stat.isDirectory()) {
      fs.rmSync(entryPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(entryPath);
    }

    this.writeAuditLog({
      context,
      eventType: 'file.deleted',
      metadata: {
        path: entryPath,
        sessionId: session.id,
        type: stat.isDirectory() ? 'directory' : 'file',
      },
      targetId: entryPath,
      userId,
    });

    return { ok: true };
  }

  writeAuditLog({ userId, context, eventType, targetId, metadata }) {
    this.authService.writeAuditLog({
      userId,
      context,
      eventType,
      targetType: 'file',
      targetId,
      result: 'success',
      metadata,
    });
  }

  assertSession(userId, sessionId, permissionKey) {
    if (!sessionId) {
      const error = new Error('Session id is required for file mode');
      error.statusCode = 400;
      error.code = 'FILE_SESSION_REQUIRED';
      throw error;
    }

    const session = this.sessionManager.assertSessionPermission(userId, sessionId, permissionKey);
    const reconciled = this.sessionManager.reconcileSessionState(session);
    if (['EXITED', 'ERROR'].includes(reconciled.status)) {
      const error = new Error('Terminal session already ended');
      error.statusCode = 410;
      error.code = 'FILE_SESSION_EXITED';
      throw error;
    }

    return reconciled;
  }
}

function readStat(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      const notFound = new Error('Path does not exist');
      notFound.statusCode = 404;
      notFound.code = 'FILE_PATH_NOT_FOUND';
      throw notFound;
    }
    throw error;
  }
}

function safeStat(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch (error) {
    return null;
  }
}

function sanitizeFileName(fileName) {
  const baseName = path.basename(String(fileName || '').replaceAll('\0', ''));
  if (baseName === '.' || baseName === '..') {
    return '';
  }
  return baseName;
}

function buildArchiveDownload(directoryPath, runtimeDir) {
  const downloadRoot = runtimeDir || os.tmpdir();
  const tempDir = fs.mkdtempSync(path.join(downloadRoot, 'rda-download-'));
  const archiveName = `${path.basename(directoryPath)}.tar.gz`;
  const archivePath = path.join(tempDir, archiveName);

  try {
    execFileSync('tar', ['-czf', archivePath, '-C', path.dirname(directoryPath), path.basename(directoryPath)], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    const archiveError = new Error('Directory download could not be prepared');
    archiveError.statusCode = 500;
    archiveError.code = 'DOWNLOAD_ARCHIVE_FAILED';
    throw archiveError;
  }

  const stat = fs.statSync(archivePath);
  return {
    cleanup: () => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
    fileName: archiveName,
    filePath: archivePath,
    size: stat.size,
  };
}

function compareEntries(left, right) {
  if (left.type !== right.type) {
    return left.type === 'directory' ? -1 : 1;
  }
  return left.name.localeCompare(right.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' });
}

module.exports = {
  FileService,
};
