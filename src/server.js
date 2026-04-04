const http = require('node:http');
const fs = require('node:fs');
const net = require('node:net');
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
  joinBasePath,
  normalizeClientPath,
  parseCookies,
  readRequestBody,
  readJsonBody,
  sendError,
  sendJson,
  sendNotFound,
  serializeCookie,
  serveStaticFile,
  stripBasePath,
  setCookie,
} = require('./http-utils');
const { getPermissionCatalog, getTerminalAccessCatalog, hasPermission } = require('./permissions');
const { getWorkspaceSandboxStatus, inspectWorkspaceRuntime } = require('./workspace-sandbox');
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

const server = http.createServer(async (req, res) => {
  const context = getRequestContext(req);
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);
    const method = req.method || 'GET';
    const isPageMethod = method === 'GET' || method === 'HEAD';
    const normalizedPath = stripBasePath(url.pathname, config.basePath);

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

    if (isPageMethod && url.pathname === '/favicon.ico') {
      serveStaticFile(res, path.join(config.publicDir, 'logo.svg'));
      return;
    }

    if (isPageMethod && config.basePath && url.pathname === '/') {
      redirect(res, joinBasePath(config.basePath, '/'));
      return;
    }

    if (isPageMethod && config.basePath && url.pathname === config.basePath) {
      redirect(res, joinBasePath(config.basePath, '/'));
      return;
    }

    if (normalizedPath === null) {
      sendNotFound(res);
      return;
    }

    if (isPageMethod && hasSensitiveQueryParams(url)) {
      redirect(res, buildSafeLocation(url));
      return;
    }

    if (method === 'POST' && normalizedPath === '/api/auth/login') {
      const body = await readJsonBody(req);
      const result = authService.login({
        username: body.username || '',
        password: body.password || '',
        context,
      });

      setCookie(res, serializeCookie(config.cookieName, result.sessionToken, {
        httpOnly: true,
        maxAge: Math.floor(config.sessionTtlMs / 1000),
        path: config.basePath || '/',
        sameSite: 'Lax',
        secure: config.secureCookies,
      }));
      sendJson(res, 200, { user: result.user });
      return;
    }

    if (method === 'POST' && normalizedPath === '/api/auth/logout') {
      const cookies = parseCookies(req);
      authService.logout(cookies[config.cookieName], context);
      setCookie(res, serializeCookie(config.cookieName, '', {
        expires: new Date(0),
        httpOnly: true,
        path: config.basePath || '/',
        sameSite: 'Lax',
        secure: config.secureCookies,
      }));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'POST' && normalizedPath === '/api/auth/change-password') {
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

    if (method === 'PATCH' && normalizedPath === '/api/auth/profile') {
      const auth = authenticateRequest(req);
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }

      const body = await readJsonBody(req);
      const user = authService.updateOwnProfile({
        context,
        currentPassword: body.currentPassword || '',
        nextPassword: body.nextPassword || '',
        userId: auth.user.id,
        username: body.username,
      });
      sendJson(res, 200, { user });
      return;
    }

    const auth = authenticateRequest(req);
    if (normalizedPath.startsWith('/api/')) {
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }

      assertPasswordChangeSatisfied(auth.user, normalizedPath);

      if (method === 'GET' && normalizedPath === '/api/me') {
        sendJson(res, 200, {
          user: auth.user,
          runtime: runtimeStatus(),
        });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/runtime') {
        sendJson(res, 200, runtimeStatus());
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/sessions') {
        const sessions = enrichSessions(sessionManager.listSessions(auth.user.id));
        sendJson(res, 200, { sessions });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/files') {
        assertPermission(auth.user, 'files.view', 'File view permission is required');
        const listing = fileService.listDirectory({
          userId: auth.user.id,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          context,
        });
        sendJson(res, 200, listing);
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/files/upload') {
        assertPermission(auth.user, 'files.upload', 'File upload permission is required');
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

      if (method === 'GET' && normalizedPath === '/api/files/download') {
        assertPermission(auth.user, 'files.download', 'File download permission is required');
        const download = fileService.getDownloadFile({
          userId: auth.user.id,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          context,
        });
        sendDownloadFile(res, download);
        return;
      }

      if (method === 'PATCH' && normalizedPath === '/api/files/rename') {
        assertPermission(auth.user, 'files.rename', 'File rename permission is required');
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

      if (method === 'DELETE' && normalizedPath === '/api/files') {
        assertPermission(auth.user, 'files.delete', 'File delete permission is required');
        const deleted = fileService.deleteEntry({
          context,
          sessionId: url.searchParams.get('sessionId'),
          targetPath: url.searchParams.get('path'),
          userId: auth.user.id,
        });
        sendJson(res, 200, deleted);
        return;
      }

      const editorOpenMatch = normalizedPath.match(/^\/api\/editor\/sessions\/([^/]+)\/open$/);
      if (method === 'POST' && editorOpenMatch) {
        assertPermission(auth.user, 'terminal.editor', 'VS Code permission is required');
        const body = await readJsonBody(req);
        const launch = await codeServerService.openEditorSession({
          context,
          sessionId: editorOpenMatch[1],
          targetPath: body.path,
          targetType: body.targetType,
          userId: auth.user.id,
        });
        sendJson(res, 200, launch);
        return;
      }

      const editorCloseMatch = normalizedPath.match(/^\/api\/editor\/sessions\/([^/]+)\/close$/);
      if (method === 'POST' && editorCloseMatch) {
        assertPermission(auth.user, 'terminal.editor', 'VS Code permission is required');
        const closed = codeServerService.closeEditorSession({
          context,
          sessionId: editorCloseMatch[1],
          userId: auth.user.id,
        });
        sendJson(res, 200, closed);
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/sessions') {
        assertPermission(auth.user, 'terminal.create', 'Terminal create permission is required');
        const body = await readJsonBody(req);
        const session = sessionManager.createSession({
          userId: auth.user.id,
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          runtimeMode: body.runtimeMode,
          startupCommand: body.startupCommand,
          context,
        });
        sendJson(res, 201, { session });
        return;
      }

      const attachMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/attach-token$/);
      if (method === 'POST' && attachMatch) {
        assertPermission(auth.user, 'terminal.connect', 'Terminal connect permission is required');
        const attachToken = sessionManager.createAttachToken({
          userId: auth.user.id,
          sessionId: attachMatch[1],
          context,
        });
        sendJson(res, 200, { attachToken });
        return;
      }

      const closeMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/close$/);
      if (method === 'POST' && closeMatch) {
        assertPermission(auth.user, 'terminal.close', 'Terminal close permission is required');
        sessionManager.closeSession({
          userId: auth.user.id,
          sessionId: closeMatch[1],
          context,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      const restartMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/restart$/);
      if (method === 'POST' && restartMatch) {
        assertPermission(auth.user, 'terminal.create', 'Terminal create permission is required');
        const session = sessionManager.restartSession({
          userId: auth.user.id,
          sessionId: restartMatch[1],
          context,
        });
        sendJson(res, 200, { session });
        return;
      }

      const updateMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/config$/);
      if (method === 'PATCH' && updateMatch) {
        assertPermission(auth.user, 'terminal.configure', 'Terminal configure permission is required');
        const body = await readJsonBody(req);
        const session = sessionManager.updateSessionConfig({
          userId: auth.user.id,
          sessionId: updateMatch[1],
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          runtimeMode: body.runtimeMode,
          startupCommand: body.startupCommand,
          context,
        });
        sendJson(res, 200, { session });
        return;
      }

      const deleteMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)$/);
      if (method === 'DELETE' && deleteMatch) {
        assertPermission(auth.user, 'terminal.delete', 'Terminal delete permission is required');
        sessionManager.deleteSession({
          userId: auth.user.id,
          sessionId: deleteMatch[1],
          context,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/users') {
        assertAnyPermission(auth.user, ['system.manageUsers', 'system.managePermissions'], 'System configuration permission is required');
        sendJson(res, 200, { users: authService.listUsers() });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/terminal-access') {
        assertPermission(auth.user, 'system.managePermissions', 'Permission configuration permission is required');
        const targetUserId = Number.parseInt(url.searchParams.get('userId') || '', 10);
        if (!Number.isInteger(targetUserId)) {
          sendJson(res, 400, { error: 'USER_ID_REQUIRED', message: 'Valid user id is required' });
          return;
        }
        sendJson(res, 200, {
          sessions: sessionManager.listSessionsForPermissionConfig(targetUserId),
        });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/audit-logs') {
        assertPermission(auth.user, 'system.viewAudit', 'Audit view permission is required');
        const limit = Number.parseInt(url.searchParams.get('limit') || '200', 10);
        sendJson(res, 200, {
          logs: authService.listAuditLogs({ limit }),
        });
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/admin/users') {
        assertPermission(auth.user, 'system.manageUsers', 'User configuration permission is required');
        const body = await readJsonBody(req);
        const user = authService.createUser({
          actorUserId: auth.user.id,
          context,
          nextPassword: body.password,
          role: body.role,
          username: body.username,
        });
        sendJson(res, 201, { user });
        return;
      }

      const adminUserMatch = normalizedPath.match(/^\/api\/admin\/users\/(\d+)$/);
      if (method === 'PATCH' && adminUserMatch) {
        assertPermission(auth.user, 'system.manageUsers', 'User configuration permission is required');
        const body = await readJsonBody(req);
        const user = authService.updateUser({
          actorUserId: auth.user.id,
          context,
          nextPassword: body.password,
          role: body.role,
          targetUserId: Number.parseInt(adminUserMatch[1], 10),
          username: body.username,
        });
        sendJson(res, 200, { user });
        return;
      }

      if (method === 'DELETE' && adminUserMatch) {
        assertPermission(auth.user, 'system.manageUsers', 'User configuration permission is required');
        const deleted = authService.deleteUser({
          actorUserId: auth.user.id,
          context,
          targetUserId: Number.parseInt(adminUserMatch[1], 10),
        });
        sendJson(res, 200, deleted);
        return;
      }

      const adminPermissionMatch = normalizedPath.match(/^\/api\/admin\/users\/(\d+)\/permissions$/);
      if (method === 'PATCH' && adminPermissionMatch) {
        assertPermission(auth.user, 'system.managePermissions', 'Permission configuration permission is required');
        const body = await readJsonBody(req);
        const user = authService.updateUserPermissions({
          actorUserId: auth.user.id,
          context,
          permissions: body.permissions,
          targetUserId: Number.parseInt(adminPermissionMatch[1], 10),
        });
        sendJson(res, 200, { user });
        return;
      }

      const adminTerminalAccessMatch = normalizedPath.match(/^\/api\/admin\/users\/(\d+)\/terminal-access$/);
      if (method === 'PATCH' && adminTerminalAccessMatch) {
        assertPermission(auth.user, 'system.managePermissions', 'Permission configuration permission is required');
        const body = await readJsonBody(req);
        const sessions = sessionManager.updateTerminalAccess({
          actorUserId: auth.user.id,
          context,
          grants: body.grants,
          targetUserId: Number.parseInt(adminTerminalAccessMatch[1], 10),
        });
        sendJson(res, 200, { sessions });
        return;
      }

      sendNotFound(res);
      return;
    }

    if (normalizedPath.startsWith('/ide/')) {
      const auth = authenticateRequest(req);
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }

      assertPasswordChangeSatisfied(auth.user, normalizedPath);
      assertPermission(auth.user, 'terminal.editor', 'VS Code permission is required');
      await proxyEditorRequest(req, res, auth.user, url, normalizedPath);
      return;
    }

    const staticPath = resolveStaticPath(normalizedPath);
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

server.on('upgrade', (req, socket, head) => {
  const url = safeParseUrl(req.url, req.headers.host || `${config.host}:${config.port}`);
  const normalizedPath = url ? stripBasePath(url.pathname, config.basePath) : null;
  if (!url || normalizedPath === null || !normalizedPath.startsWith('/ide/')) {
    if (!url || normalizedPath !== '/ws/terminal') {
      socket.destroy();
    }
    return;
  }

  const cookies = parseCookies(req);
  const auth = authService.authenticateRequest(cookies[config.cookieName]);
  if (!auth) {
    sendUpgradeError(socket, 401, 'UNAUTHORIZED', 'Login required');
    return;
  }

  try {
    assertPasswordChangeSatisfied(auth.user, normalizedPath);
    assertPermission(auth.user, 'terminal.editor', 'VS Code permission is required');
    proxyEditorUpgrade(req, socket, head, auth.user, url, normalizedPath);
  } catch (error) {
    sendUpgradeError(socket, error.statusCode || 500, error.code || 'INTERNAL_ERROR', error.message || 'Proxy failed');
  }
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
    basePath: config.basePath,
    defaultShell: config.defaultShell,
    defaultWorkdir: config.defaultWorkdir,
    maxTerminalSessionsPerUser: config.maxTerminalSessionsPerUser,
    permissionCatalog: getPermissionCatalog(),
    terminalAccessCatalog: getTerminalAccessCatalog(),
    tmuxAvailable: tmuxAdapter.isAvailable(),
    workspaceSandbox: getWorkspaceSandboxStatus(config),
  };
}

function enrichSessions(sessions) {
  return sessions.map((session) => {
    const runtime = inspectWorkspaceRuntime({
      config,
      runtimeMode: session.runtimeMode,
      sessionId: session.id,
    });
    return {
      ...session,
      editorOpen: codeServerService.hasSessionEditor(session.id),
      requiresRestart: runtime.requiresRestart,
      sandboxVersion: runtime.sandboxVersion,
    };
  });
}

function assertPermission(user, permissionKey, message) {
  if (hasPermission(user, permissionKey)) {
    return;
  }

  const error = new Error(message || 'Permission denied');
  error.statusCode = 403;
  error.code = 'PERMISSION_DENIED';
  throw error;
}

function assertAnyPermission(user, permissionKeys, message) {
  if (permissionKeys.some((permissionKey) => hasPermission(user, permissionKey))) {
    return;
  }

  const error = new Error(message || 'Permission denied');
  error.statusCode = 403;
  error.code = 'PERMISSION_DENIED';
  throw error;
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

async function proxyEditorRequest(req, res, user, url, normalizedPath) {
  const target = codeServerService.getProxyTarget({
    sessionId: parseEditorProxyPath(normalizedPath).sessionId,
    userId: user.id,
  });
  const upstreamPath = buildEditorUpstreamPath(url, normalizedPath);
  const headers = {
    ...req.headers,
    host: req.headers.host || `${target.host}:${target.port}`,
    'x-forwarded-host': req.headers.host || '',
    'x-forwarded-proto': req.headers['x-forwarded-proto'] || (config.secureCookies ? 'https' : 'http'),
  };

  const upstream = http.request({
    headers,
    host: target.host,
    method: req.method,
    path: upstreamPath,
    port: target.port,
  }, (upstreamRes) => {
    const responseHeaders = { ...upstreamRes.headers };
    rewriteLocationHeader(responseHeaders, target.sessionId);
    res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
    upstreamRes.pipe(res);
  });

  upstream.on('error', (error) => {
    const proxyError = new Error(`VS Code proxy failed: ${error.message}`);
    proxyError.statusCode = 502;
    proxyError.code = 'EDITOR_PROXY_FAILED';
    if (!res.headersSent) {
      sendError(res, proxyError);
    } else {
      res.destroy(proxyError);
    }
  });

  req.pipe(upstream);
}

function proxyEditorUpgrade(req, socket, head, user, url, normalizedPath) {
  const target = codeServerService.getProxyTarget({
    sessionId: parseEditorProxyPath(normalizedPath).sessionId,
    userId: user.id,
  });
  const upstreamSocket = net.connect(target.port, target.host);
  const upstreamPath = buildEditorUpstreamPath(url, normalizedPath);

  socket.pause();
  upstreamSocket.once('connect', () => {
    const headers = buildUpgradeHeaders(req);
    let requestText = `${req.method || 'GET'} ${upstreamPath} HTTP/${req.httpVersion}\r\n`;
    for (const [name, value] of headers) {
      requestText += `${name}: ${value}\r\n`;
    }
    requestText += '\r\n';

    upstreamSocket.write(requestText);
    if (head.length > 0) {
      upstreamSocket.write(head);
    }

    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
    socket.resume();
  });

  upstreamSocket.on('error', (error) => {
    socket.destroy(error);
  });

  socket.on('error', () => {
    upstreamSocket.destroy();
  });
}

function buildUpgradeHeaders(req) {
  const headers = [];
  for (let index = 0; index < req.rawHeaders.length; index += 2) {
    const name = req.rawHeaders[index];
    const value = req.rawHeaders[index + 1];
    if (!name || name.toLowerCase() === 'host') {
      continue;
    }
    headers.push([name, value]);
  }
  headers.push(['Host', req.headers.host || `${config.host}:${config.port}`]);
  headers.push(['X-Forwarded-Host', req.headers.host || '']);
  headers.push(['X-Forwarded-Proto', req.headers['x-forwarded-proto'] || (config.secureCookies ? 'https' : 'http')]);
  return headers;
}

function parseEditorProxyPath(pathname) {
  const match = pathname.match(/^\/ide\/([^/]+)(\/.*)?$/);
  if (!match) {
    const error = new Error('Invalid VS Code proxy path');
    error.statusCode = 404;
    error.code = 'EDITOR_PROXY_NOT_FOUND';
    throw error;
  }

  return {
    sessionId: match[1],
    upstreamPath: match[2] || '/',
  };
}

function buildEditorUpstreamPath(url, normalizedPath) {
  const { upstreamPath } = parseEditorProxyPath(normalizedPath);
  return `${upstreamPath}${url.search || ''}`;
}

function rewriteLocationHeader(headers, sessionId) {
  const location = headers.location;
  if (!location) {
    return;
  }

  if (location.startsWith('http://') || location.startsWith('https://')) {
    const parsed = new URL(location);
    headers.location = joinBasePath(config.basePath, `/ide/${sessionId}${parsed.pathname}${parsed.search}${parsed.hash}`);
    return;
  }

  if (location.startsWith('/')) {
    headers.location = joinBasePath(config.basePath, `/ide/${sessionId}${location}`);
  }
}

function safeParseUrl(rawUrl, host) {
  try {
    return new URL(rawUrl, `http://${host}`);
  } catch (error) {
    return null;
  }
}

function sendUpgradeError(socket, statusCode, code, message) {
  const body = JSON.stringify({ error: code, message });
  socket.write(
    `HTTP/1.1 ${statusCode} Error\r\n` +
    'Connection: close\r\n' +
    'Content-Type: application/json; charset=utf-8\r\n' +
    `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
    body,
  );
  socket.destroy();
}

function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

function hasSensitiveQueryParams(url) {
  return url.searchParams.has('username') || url.searchParams.has('password');
}

function buildSafeLocation(url) {
  const sanitized = new URL(url.toString());
  sanitized.searchParams.delete('username');
  sanitized.searchParams.delete('password');
  const normalizedPath = stripBasePath(sanitized.pathname, config.basePath) || '/';
  return `${joinBasePath(config.basePath, normalizedPath)}${sanitized.search}${sanitized.hash}`;
}

function assertPasswordChangeSatisfied(user, pathname) {
  if (!user?.mustChangePassword) {
    return;
  }
  if (pathname === '/api/me' || pathname === '/api/auth/change-password' || pathname === '/api/auth/profile' || pathname === '/api/auth/logout') {
    return;
  }

  const error = new Error('Password change is required before using the workspace');
  error.statusCode = 403;
  error.code = 'PASSWORD_CHANGE_REQUIRED';
  throw error;
}
