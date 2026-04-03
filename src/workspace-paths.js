const fs = require('node:fs');
const path = require('node:path');

function resolveWorkspaceRoot(rootPath) {
  return safeRealpath(path.resolve(String(rootPath || '/')));
}

function resolveWorkspacePath(targetPath, workspaceRoot) {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const candidate = buildCandidatePath(targetPath, root);
  const comparable = resolveComparablePath(candidate);
  if (!isSameOrDescendant(root, comparable)) {
    const error = new Error('Target path is outside the workspace root');
    error.statusCode = 403;
    error.code = 'WORKSPACE_PATH_FORBIDDEN';
    throw error;
  }

  return candidate;
}

function parentPathFor(targetPath, workspaceRoot) {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const currentPath = resolveWorkspacePath(targetPath, root);
  if (samePath(currentPath, root)) {
    return null;
  }

  const parentPath = path.dirname(currentPath);
  return samePath(parentPath, root) || isSameOrDescendant(root, resolveComparablePath(parentPath))
    ? parentPath
    : null;
}

function isSameOrDescendant(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function samePath(left, right) {
  return resolveComparablePath(left) === resolveComparablePath(right);
}

function buildCandidatePath(targetPath, workspaceRoot) {
  const rawTarget = String(targetPath || '').trim();
  if (!rawTarget) {
    return workspaceRoot;
  }

  return path.isAbsolute(rawTarget)
    ? path.resolve(rawTarget)
    : path.resolve(workspaceRoot, rawTarget);
}

function resolveComparablePath(candidatePath) {
  if (fs.existsSync(candidatePath)) {
    return safeRealpath(candidatePath);
  }

  const parentPath = path.dirname(candidatePath);
  const comparableParent = fs.existsSync(parentPath)
    ? safeRealpath(parentPath)
    : path.resolve(parentPath);
  return path.join(comparableParent, path.basename(candidatePath));
}

function safeRealpath(targetPath) {
  try {
    return fs.realpathSync(targetPath);
  } catch (error) {
    return path.resolve(targetPath);
  }
}

module.exports = {
  parentPathFor,
  resolveWorkspacePath,
  resolveWorkspaceRoot,
  samePath,
};
