const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { joinBasePath } = require('./http-utils');
const { resolveWorkspacePath, resolveWorkspaceRoot } = require('./workspace-paths');

class CodeServerService {
  constructor({ authService, config, logger, sessionManager }) {
    this.authService = authService;
    this.config = config;
    this.logger = logger;
    this.sessionManager = sessionManager;
    this.sessions = new Map();
  }

  getRuntimeStatus() {
    if (!this.isAvailable()) {
      return {
        available: false,
        reason: 'code-server binary not found',
      };
    }

    return {
      available: true,
      bindHost: this.config.codeServerBindHost,
      publicHost: this.config.codeServerPublicHost || null,
      proxyPathPrefix: joinBasePath(this.config.basePath, '/ide'),
    };
  }

  isAvailable() {
    const result = spawnSync(this.config.codeServerBinary, ['--version'], { encoding: 'utf8' });
    return result.status === 0;
  }

  async openEditorSession({ userId, sessionId, targetPath, targetType, context }) {
    if (!this.isAvailable()) {
      const error = new Error('code-server is not installed on this host');
      error.statusCode = 503;
      error.code = 'CODE_SERVER_UNAVAILABLE';
      throw error;
    }

    const session = this.assertLiveSession(userId, sessionId);
    const normalizedTargetPath = this.resolveTargetPath({
      session,
      targetPath,
      targetType,
    });
    let record = this.sessions.get(sessionId);
    const reused = Boolean(record && record.targetPath === normalizedTargetPath);
    if (record && record.targetPath !== normalizedTargetPath) {
      this.stopSessionEditor(sessionId, 'retarget');
      record = null;
    }

    if (!record) {
      record = await this.startSessionEditor(sessionId, normalizedTargetPath, targetType);
    }

    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'editor.session.opened',
      targetType: 'terminal_session',
      targetId: sessionId,
      result: 'success',
      metadata: {
        editorTargetPath: normalizedTargetPath,
        editorTargetType: targetType,
        port: record.port,
      },
    });

    return {
      available: true,
      reused,
      url: buildEditorUrl({
        basePath: this.config.basePath,
        sessionId,
      }),
    };
  }

  closeEditorSession({ userId, sessionId, context }) {
    const session = this.sessionManager.assertSessionPermission(userId, sessionId, 'terminal.editor');
    const stopped = this.stopSessionEditor(sessionId, 'user_closed');

    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'editor.session.closed',
      targetType: 'terminal_session',
      targetId: session.id,
      result: 'success',
      metadata: {
        stopped,
      },
    });

    return { ok: true, stopped };
  }

  stopSessionEditor(sessionId, reason = 'closed') {
    const record = this.sessions.get(sessionId);
    if (!record) {
      return false;
    }

    record.stopped = true;
    this.sessions.delete(sessionId);
    try {
      record.process.kill('SIGTERM');
    } catch (error) {
      this.logger.warn('Failed to stop code-server', {
        error: error.message,
        sessionId,
      });
    }

    fs.rmSync(record.runtimeDir, { recursive: true, force: true });
    this.logger.info('Stopped code-server session', {
      reason,
      sessionId,
    });
    return true;
  }

  async startSessionEditor(sessionId, targetPath, targetType) {
    const port = await findAvailablePort(this.config.codeServerBasePort);
    const runtimeDir = path.join(this.config.runtimeDir, 'code-server', sessionId);
    fs.mkdirSync(runtimeDir, { recursive: true });

    const args = [
      '--bind-addr',
      `${this.config.codeServerBindHost}:${port}`,
      '--auth',
      'none',
      '--disable-telemetry',
      '--disable-update-check',
      '--abs-proxy-base-path',
      joinBasePath(this.config.basePath, `/ide/${sessionId}`),
      '--user-data-dir',
      path.join(runtimeDir, 'user-data'),
      '--extensions-dir',
      path.join(runtimeDir, 'extensions'),
      targetPath,
    ];

    const child = spawn(this.config.codeServerBinary, args, {
      cwd: runtimeDir,
      detached: false,
      env: buildCodeServerEnv(),
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    child.stderr.on('data', (chunk) => {
      this.logger.warn('code-server stderr', {
        message: String(chunk).trim(),
        sessionId,
      });
    });

    const record = {
      port,
      process: child,
      runtimeDir,
      stopped: false,
      targetPath,
      targetType,
    };

    child.once('exit', (code, signal) => {
      if (!record.stopped) {
        this.sessions.delete(sessionId);
        fs.rmSync(record.runtimeDir, { recursive: true, force: true });
        this.logger.info('code-server exited', {
          code,
          sessionId,
          signal,
        });
      }
    });

    try {
      await waitForPort(this.config.codeServerBindHost, port, 8000);
    } catch (error) {
      record.stopped = true;
      try {
        child.kill('SIGTERM');
      } catch (killError) {
        this.logger.warn('Failed to stop booting code-server', {
          error: killError.message,
          sessionId,
        });
      }
      fs.rmSync(record.runtimeDir, { recursive: true, force: true });
      throw error;
    }
    this.sessions.set(sessionId, record);
    this.logger.info('Started code-server session', {
      port,
      sessionId,
      targetPath,
    });
    return record;
  }

  assertLiveSession(userId, sessionId) {
    const session = this.sessionManager.assertSessionPermission(userId, sessionId, 'terminal.editor');
    const reconciled = this.sessionManager.reconcileSessionState(session);
    if (['EXITED', 'ERROR'].includes(reconciled.status)) {
      const error = new Error('Terminal session already ended');
      error.statusCode = 410;
      error.code = 'EDITOR_SESSION_EXITED';
      throw error;
    }

    return reconciled;
  }

  hasSessionEditor(sessionId) {
    return this.sessions.has(sessionId);
  }

  getProxyTarget({ userId, sessionId }) {
    this.assertLiveSession(userId, sessionId);
    const record = this.sessions.get(sessionId);
    if (!record) {
      const error = new Error('VS Code session is not running');
      error.statusCode = 404;
      error.code = 'EDITOR_SESSION_NOT_FOUND';
      throw error;
    }

    return {
      host: this.config.codeServerBindHost,
      port: record.port,
      sessionId,
    };
  }

  resolveTargetPath({ session, targetPath, targetType }) {
    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.defaultWorkdir);
    const resolvedTargetPath = resolveWorkspacePath(targetPath || workspaceRoot, workspaceRoot);
    const stat = readStat(resolvedTargetPath);

    if (targetType === 'directory' && !stat.isDirectory()) {
      const error = new Error('Target path is not a directory');
      error.statusCode = 400;
      error.code = 'EDITOR_TARGET_NOT_DIRECTORY';
      throw error;
    }

    if (targetType === 'file' && !stat.isFile()) {
      const error = new Error('Target path is not a file');
      error.statusCode = 400;
      error.code = 'EDITOR_TARGET_NOT_FILE';
      throw error;
    }

    return resolvedTargetPath;
  }
}

function buildEditorUrl({ basePath, sessionId }) {
  return joinBasePath(basePath, `/ide/${sessionId}/`);
}

function buildCodeServerEnv() {
  const env = {
    ...process.env,
  };

  for (const key of Object.keys(env)) {
    if (key.startsWith('VSCODE_')) {
      delete env[key];
    }
  }

  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

function readStat(targetPath) {
  try {
    return fs.statSync(targetPath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      const notFound = new Error('Path does not exist');
      notFound.statusCode = 404;
      notFound.code = 'EDITOR_TARGET_NOT_FOUND';
      throw notFound;
    }
    throw error;
  }
}

function waitForPort(host, port, timeoutMs) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ host, port }, () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error('Timed out waiting for code-server to start'));
          return;
        }
        setTimeout(attempt, 150);
      });
    };

    attempt();
  });
}

function findAvailablePort(startPort) {
  let nextPort = startPort;
  return new Promise((resolve, reject) => {
    const tryListen = () => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => {
        nextPort += 1;
        if (nextPort > startPort + 2000) {
          reject(new Error('No available port found for code-server'));
          return;
        }
        tryListen();
      });
      server.listen(nextPort, '127.0.0.1', () => {
        const port = nextPort;
        server.close(() => resolve(port));
      });
    };
    tryListen();
  });
}

module.exports = {
  CodeServerService,
};
