const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

class FileService {
  constructor({ authService, config }) {
    this.authService = authService;
    this.config = config;
  }

  listDirectory({ userId, targetPath, context }) {
    const directoryPath = resolveInputPath(targetPath, this.config.defaultWorkdir);
    const stat = readStat(directoryPath);
    if (!stat.isDirectory()) {
      const error = new Error('Target path is not a directory');
      error.statusCode = 400;
      error.code = 'FILE_PATH_NOT_DIRECTORY';
      throw error;
    }

    const entries = fs.readdirSync(directoryPath, { withFileTypes: true })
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
      },
      targetId: directoryPath,
      userId,
    });

    return {
      currentPath: directoryPath,
      parentPath: parentPathFor(directoryPath),
      entries,
    };
  }

  uploadFile({ userId, directoryPath, fileName, content, context }) {
    const targetDirectory = resolveInputPath(directoryPath, this.config.defaultWorkdir);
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
    fs.writeFileSync(targetPath, content);
    const stat = fs.statSync(targetPath);

    this.writeAuditLog({
      context,
      eventType: 'file.uploaded',
      metadata: {
        directoryPath: targetDirectory,
        fileName: safeName,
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

  getDownloadFile({ userId, targetPath, context }) {
    const filePath = resolveInputPath(targetPath, this.config.defaultWorkdir);
    const stat = readStat(filePath);
    if (!stat.isFile()) {
      const error = new Error('Target path is not a file');
      error.statusCode = 400;
      error.code = 'DOWNLOAD_TARGET_NOT_FILE';
      throw error;
    }

    this.writeAuditLog({
      context,
      eventType: 'file.downloaded',
      metadata: {
        size: stat.size,
      },
      targetId: filePath,
      userId,
    });

    return {
      fileName: path.basename(filePath),
      filePath,
      size: stat.size,
    };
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
}

function resolveInputPath(targetPath, fallbackPath) {
  const candidate = String(targetPath || '').trim();
  if (!candidate) {
    return fallbackPath;
  }

  const expanded = candidate.startsWith(`~${path.sep}`) || candidate === '~'
    ? path.join(os.homedir(), candidate.slice(1))
    : candidate;

  return path.resolve(expanded);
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

function parentPathFor(targetPath) {
  const parent = path.dirname(targetPath);
  return parent === targetPath ? null : parent;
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
