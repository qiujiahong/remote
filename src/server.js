const { createServer } = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createConfig } = require('./config');
const { createLogger } = require('./logger');
const { AppDatabase } = require('./db');
const { AuthService } = require('./auth-service');
const { CodeServerService } = require('./code-server-service');
const { FileService } = require('./file-service');
const { TerminalSessionManager } = require('./session-manager');
const { TmuxAdapter } = require('./tmux-adapter');
const {
  getRequestContext,
  normalizeClientPath,
  parseCookies,
  readRequestBody,
  readJsonBody,
  sendError,
  sendJson,
  sendNotFound,
  serializeCookie,
  serveStaticFile,
  setCookie,
} = require('./http-utils');
const { createTerminalGateway } = require('./websocket-gateway');

const config = createConfig();
const logger = createLogger(config.logLevel);
const db = new AppDatabase(config, logger);
db.initialize();

const authService = new AuthService({ db, config, logger });
const tmuxAdapter = new TmuxAdapter(config, logger);
const sessionManager = new TerminalSessionManager({
  authService,
  config,
  db,
  lifecycleHooks: {
    onSessionTerminated: (session, reason) => {
      codeServerService.stopSessionEditor(session?.id, reason);
    },
  },
  logger,
  tmuxAdapter,
});
const codeServerService = new CodeServerService({
  authService,
  config,
  logger,
  sessionManager,
});
const fileService = new FileService({ authService, config, sessionManager });

const server = createServer(async (req, res) => {
  const context = getRequestContext(req);
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);
    const method = req.method || 'GET';

    if (method === 'GET' && url.pathname === '/healthz') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'GET' && url.pathname === '/readyz') {
      sendJson(res, 200, {
        ok: true,
        checks: {
          database: true,
          tmux: tmuxAdapter.isAvailable(),
        },
      });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const result = authService.login({
        username: body.username || '',
        password: body.password || '',
        context,
      });

      setCookie(res, serializeCookie(config.cookieName, result.sessionToken, {
        httpOnly: true,
        maxAge: Math.floor(config.sessionTtlMs / 1000),
        path: '/',
        sameSite: 'Lax',
        secure: config.secureCookies,
      }));
      sendJson(res, 200, { user: result.user });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/logout') {
      const cookies = parseCookies(req);
      authService.logout(cookies[config.cookieName], context);
      setCookie(res, serializeCookie(config.cookieName, '', {
        expires: new Date(0),
        httpOnly: true,
        path: '/',
        sameSite: 'Lax',
        secure: config.secureCookies,
      }));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/change-password') {
      const auth = authenticateRequest(req);
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }

      const body = await readJsonBody(req);
      authService.changePassword({
        userId: auth.user.id,
        currentPassword: body.currentPassword || '',
        nextPassword: body.nextPassword || '',
        context,
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    const auth = authenticateRequest(req);
    if (url.pathname.startsWith('/api/')) {
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/me') {
        sendJson(res, 200, {
          user: auth.user,
          runtime: runtimeStatus(),
        });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/runtime') {
        sendJson(res, 200, runtimeStatus());
        return;
      }

      if (method === 'GET' && url.pathname === '/api/sessions') {
        const sessions = sessionManager.listSessions(auth.user.id);
        sendJson(res, 200, { sessions });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/files') {
        const listing = fileService.listDirectory({
          userId: auth.user.id,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          context,
        });
        sendJson(res, 200, listing);
        return;
      }

      if (method === 'POST' && url.pathname === '/api/files/upload') {
        const content = await readRequestBody(req, 100 * 1024 * 1024);
        const uploadResult = fileService.uploadFile({
          userId: auth.user.id,
          directoryPath: url.searchParams.get('path'),
          fileName: url.searchParams.get('name'),
          content,
          context,
          sessionId: url.searchParams.get('sessionId'),
        });
        sendJson(res, 201, uploadResult);
        return;
      }

      if (method === 'GET' && url.pathname === '/api/files/download') {
        const download = fileService.getDownloadFile({
          userId: auth.user.id,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          context,
        });
        sendDownloadFile(res, download);
        return;
      }

      if (method === 'PATCH' && url.pathname === '/api/files/rename') {
        const body = await readJsonBody(req);
        const renamed = fileService.renameEntry({
          context,
          nextName: body.nextName,
          sessionId: body.sessionId,
          targetPath: body.path,
          userId: auth.user.id,
        });
        sendJson(res, 200, renamed);
        return;
      }

      if (method === 'DELETE' && url.pathname === '/api/files') {
        const deleted = fileService.deleteEntry({
          context,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          userId: auth.user.id,
        });
        sendJson(res, 200, deleted);
        return;
      }

      const editorOpenMatch = url.pathname.match(/^\/api\/editor\/sessions\/([^/]+)\/open$/);
      if (method === 'POST' && editorOpenMatch) {
        const body = await readJsonBody(req);
        const launch = await codeServerService.openEditorSession({
          context,
          requestHost: req.headers.host || '',
          sessionId: editorOpenMatch[1],
          targetPath: body.path,
          targetType: body.targetType,
          userId: auth.user.id,
        });
        sendJson(res, 200, launch);
        return;
      }

      const editorCloseMatch = url.pathname.match(/^\/api\/editor\/sessions\/([^/]+)\/close$/);
      if (method === 'POST' && editorCloseMatch) {
        const closed = codeServerService.closeEditorSession({
          context,
          sessionId: editorCloseMatch[1],
          userId: auth.user.id,
        });
        sendJson(res, 200, closed);
        return;
      }

      if (method === 'POST' && url.pathname === '/api/sessions') {
        const body = await readJsonBody(req);
        const session = sessionManager.createSession({
          userId: auth.user.id,
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          startupCommand: body.startupCommand,
          context,
        });
        sendJson(res, 201, { session });
        return;
      }

      const attachMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)\/attach-token$/);
      if (method === 'POST' && attachMatch) {
        const attachToken = sessionManager.createAttachToken({
          userId: auth.user.id,
          sessionId: attachMatch[1],
          context,
        });
        sendJson(res, 200, { attachToken });
        return;
      }

      const closeMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)\/close$/);
      if (method === 'POST' && closeMatch) {
        sessionManager.closeSession({
          userId: auth.user.id,
          sessionId: closeMatch[1],
          context,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      const restartMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)\/restart$/);
      if (method === 'POST' && restartMatch) {
        const session = sessionManager.restartSession({
          userId: auth.user.id,
          sessionId: restartMatch[1],
          context,
        });
        sendJson(res, 200, { session });
        return;
      }

      const updateMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)\/config$/);
      if (method === 'PATCH' && updateMatch) {
        const body = await readJsonBody(req);
        const session = sessionManager.updateSessionConfig({
          userId: auth.user.id,
          sessionId: updateMatch[1],
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          startupCommand: body.startupCommand,
          context,
        });
        sendJson(res, 200, { session });
        return;
      }

      const deleteMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)$/);
      if (method === 'DELETE' && deleteMatch) {
        sessionManager.deleteSession({
          userId: auth.user.id,
          sessionId: deleteMatch[1],
          context,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      sendNotFound(res);
      return;
    }

    const staticPath = resolveStaticPath(url.pathname);
    if (serveStaticFile(res, staticPath)) {
      return;
    }

    sendNotFound(res);
  } catch (error) {
    logger.error('Request failed', {
      error: error.message,
      method: req.method,
      path: req.url,
      requestId: context.requestId,
    });
    sendError(res, error);
  }
});

createTerminalGateway({
  authService,
  config,
  logger,
  server,
  sessionManager,
});

server.listen(config.port, config.host, () => {
  logger.info('Server listening', {
    host: config.host,
    port: config.port,
    tmuxAvailable: tmuxAdapter.isAvailable(),
    tmuxSocketPath: config.tmuxSocketPath,
  });
});

function authenticateRequest(req) {
  const cookies = parseCookies(req);
  return authService.authenticateRequest(cookies[config.cookieName]);
}

function resolveStaticPath(urlPath) {
  if (urlPath === '/vendor/xterm.js') {
    return path.join(config.rootDir, 'node_modules', '@xterm', 'xterm', 'lib', 'xterm.js');
  }

  if (urlPath === '/vendor/xterm.css') {
    return path.join(config.rootDir, 'node_modules', '@xterm', 'xterm', 'css', 'xterm.css');
  }

  if (urlPath === '/vendor/addon-fit.js') {
    return path.join(config.rootDir, 'node_modules', '@xterm', 'addon-fit', 'lib', 'addon-fit.js');
  }

  return path.join(config.publicDir, normalizeClientPath(urlPath));
}

function runtimeStatus() {
  return {
    editor: codeServerService.getRuntimeStatus(),
    defaultShell: config.defaultShell,
    defaultWorkdir: config.defaultWorkdir,
    maxTerminalSessionsPerUser: config.maxTerminalSessionsPerUser,
    tmuxAvailable: tmuxAdapter.isAvailable(),
  };
}

function sendDownloadFile(res, download) {
  res.writeHead(200, {
    'Content-Disposition': buildAttachmentDisposition(download.fileName),
    'Content-Length': download.size,
    'Content-Type': 'application/octet-stream',
  });
  fs.createReadStream(download.filePath).pipe(res);
}

function buildAttachmentDisposition(fileName) {
  const safeAsciiName = fileName.replaceAll(/["\\]/g, '_');
  return `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
