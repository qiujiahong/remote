const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const tls = require('node:tls');
const { buildDatabaseConfigView, createConfig } = require('./config');
const { createLogger } = require('./logger');
const { AppDatabase } = require('./db');
const { AuthService } = require('./auth-service');
const { CodeServerService } = require('./code-server-service');
const { ConfigBundleService } = require('./config-bundle-service');
const { FileService } = require('./file-service');
const { TerminalSessionManager } = require('./session-manager');
const { TmuxAdapter } = require('./tmux-adapter');
const {
  collapseProxyBasePath,
  getRequestContext,
  injectHtmlBaseHref,
  joinBasePath,
  matchesBasePathRoute,
  normalizeClientPath,
  parseCookies,
  readRequestBody,
  readJsonBody,
  sendError,
  sendHtml,
  sendJson,
  sendNotFound,
  serializeCookie,
  serveStaticFile,
  stripBasePath,
  setCookie,
} = require('./http-utils');
const { getPermissionCatalog, getTerminalAccessCatalog, hasPermission } = require('./permissions');
const {
  normalizeServiceProxies,
  normalizeServiceProxyPath,
  normalizeServiceProxyTargetUrl,
  parseServiceProxyTarget,
} = require('./service-proxy-config');
const { getWorkspaceSandboxStatus, inspectWorkspaceRuntime } = require('./workspace-sandbox');
const { createTerminalGateway } = require('./websocket-gateway');

const config = createConfig();
const logger = createLogger(config.logLevel);
const db = new AppDatabase(config, logger);
db.initialize();
hydrateMutableConfig();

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
const configBundleService = new ConfigBundleService({
  authService,
  config,
  db,
  sessionManager,
  updateSystemSettings,
});

const server = http.createServer(async (req, res) => {
  const context = getRequestContext(req);
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);
    const method = req.method || 'GET';
    const isPageMethod = method === 'GET' || method === 'HEAD';
    const normalizedPath = stripBasePath(url.pathname, config.basePath);

    if (method === 'GET' && matchesBasePathRoute(url.pathname, config.basePath, '/healthz')) {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'GET' && matchesBasePathRoute(url.pathname, config.basePath, '/readyz')) {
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

    const collapsedProxyBasePath = collapseSelfProxyBasePathAlias(url.pathname);
    if (collapsedProxyBasePath) {
      redirect(res, `${collapsedProxyBasePath}${url.search}${url.hash}`);
      return;
    }

    if (normalizedPath === null && !isReservedRootPath(url.pathname) && isTerminalProxyRequestPath(url.pathname)) {
      const auth = authenticateRequest(req);
      if (!auth) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Login required' });
        return;
      }
      assertPasswordChangeSatisfied(auth.user, url.pathname);
      await proxyTerminalRequest(req, res, auth.user, url);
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
        path: '/',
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
        path: '/',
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
        assertPermission(auth.user, 'workspace.sessions.view', 'Terminal workspace view permission is required');
        const sessions = enrichSessions(sessionManager.listSessions(auth.user.id));
        sendJson(res, 200, { sessions });
        return;
      }

      const currentDirectoryMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/current-directory$/);
      if (method === 'GET' && currentDirectoryMatch) {
        const directory = sessionManager.getCurrentWorkingDirectory({
          sessionId: currentDirectoryMatch[1],
          userId: auth.user.id,
        });
        sendJson(res, 200, directory);
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/files') {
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
        const closed = codeServerService.closeEditorSession({
          context,
          sessionId: editorCloseMatch[1],
          userId: auth.user.id,
        });
        sendJson(res, 200, closed);
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/sessions') {
        assertPermission(auth.user, 'workspace.sessions.view', 'Terminal workspace view permission is required');
        assertPermission(auth.user, 'terminal.create', 'Terminal create permission is required');
        const body = await readJsonBody(req);
        const session = sessionManager.createSession({
          userId: auth.user.id,
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          runtimeMode: body.runtimeMode,
          startupCommand: body.startupCommand,
          externalServiceUrl: body.externalServiceUrl,
          serviceProxies: body.serviceProxies,
          context,
        });
        sendJson(res, 201, { session });
        return;
      }

      const attachMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)\/attach-token$/);
      if (method === 'POST' && attachMatch) {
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
        const body = await readJsonBody(req);
        const session = sessionManager.updateSessionConfig({
          userId: auth.user.id,
          sessionId: updateMatch[1],
          displayName: body.displayName,
          cwd: body.cwd,
          shell: body.shell,
          runtimeMode: body.runtimeMode,
          startupCommand: body.startupCommand,
          externalServiceUrl: body.externalServiceUrl,
          serviceProxies: body.serviceProxies,
          context,
        });
        sendJson(res, 200, { session });
        return;
      }

      const deleteMatch = normalizedPath.match(/^\/api\/sessions\/([^/]+)$/);
      if (method === 'DELETE' && deleteMatch) {
        sessionManager.deleteSession({
          userId: auth.user.id,
          sessionId: deleteMatch[1],
          context,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/users') {
        assertAnyPermission(auth.user, ['users.view', 'users.edit', 'users.create', 'roles.view', 'roles.edit', 'roles.create', 'permissions.view', 'permissions.edit'], 'System configuration permission is required');
        sendJson(res, 200, { users: authService.listUsers() });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/roles') {
        assertAnyPermission(auth.user, ['roles.view', 'roles.edit', 'roles.create', 'permissions.view', 'permissions.edit'], 'Permission configuration permission is required');
        sendJson(res, 200, { roles: authService.listRoles() });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/terminal-access') {
        assertAnyPermission(auth.user, ['permissions.view', 'permissions.edit'], 'Permission configuration permission is required');
        const targetRoleKey = String(url.searchParams.get('roleKey') || '').trim().toLowerCase();
        if (!targetRoleKey) {
          sendJson(res, 400, { error: 'ROLE_KEY_REQUIRED', message: 'Valid role key is required' });
          return;
        }
        sendJson(res, 200, {
          sessions: sessionManager.listSessionsForPermissionConfig(targetRoleKey),
        });
        return;
      }

      if (method === 'GET' && normalizedPath === '/api/admin/audit-logs') {
        assertPermission(auth.user, 'audit.view', 'Audit view permission is required');
        const limit = Number.parseInt(url.searchParams.get('limit') || '200', 10);
        sendJson(res, 200, {
          logs: authService.listAuditLogs({ limit }),
        });
        return;
      }

      if (normalizedPath === '/api/admin/system-settings') {
        assertAdminUser(auth.user);
        if (method === 'GET') {
          sendJson(res, 200, { settings: getSystemSettingsPayload() });
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextSettings = updateSystemSettings({
            context,
            publicUrlPrefix: body.publicUrlPrefix,
            serviceProxies: body.serviceProxies,
            systemWorkdirRoot: body.systemWorkdirRoot,
            userId: auth.user.id,
          });
          sendJson(res, 200, { settings: nextSettings });
          return;
        }
      }

      if (method === 'POST' && normalizedPath === '/api/admin/config-bundles/export') {
        assertAdminUser(auth.user);
        const body = await readJsonBody(req);
        sendJson(res, 200, {
          bundle: configBundleService.buildExportBundle({
            sessionIds: body.sessionIds,
            userId: auth.user.id,
          }),
        });
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/admin/config-bundles/import/analyze') {
        assertAdminUser(auth.user);
        const body = await readJsonBody(req);
        sendJson(res, 200, configBundleService.analyzeImport({
          bundle: body.bundle,
          userId: auth.user.id,
        }));
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/admin/config-bundles/import/apply') {
        assertAdminUser(auth.user);
        const body = await readJsonBody(req);
        sendJson(res, 200, configBundleService.applyImport({
          actorUserId: auth.user.id,
          bundle: body.bundle,
          context,
          decisions: body.decisions,
        }));
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/admin/users') {
        assertPermission(auth.user, 'users.create', 'User creation permission is required');
        const body = await readJsonBody(req);
        const result = authService.createUser({
          actorUserId: auth.user.id,
          context,
          nextPassword: body.password,
          role: body.role,
          roles: body.roles,
          username: body.username,
        });
        sendJson(res, 201, result);
        return;
      }

      if (method === 'POST' && normalizedPath === '/api/admin/roles') {
        assertPermission(auth.user, 'roles.create', 'Role creation permission is required');
        const body = await readJsonBody(req);
        const role = authService.createRole({
          actorUserId: auth.user.id,
          context,
          key: body.key,
          label: body.label,
          permissions: body.permissions,
        });
        sendJson(res, 201, { role });
        return;
      }

      const adminUserMatch = normalizedPath.match(/^\/api\/admin\/users\/(\d+)$/);
      if (method === 'PATCH' && adminUserMatch) {
        assertPermission(auth.user, 'users.edit', 'User edit permission is required');
        const body = await readJsonBody(req);
        const user = authService.updateUser({
          actorUserId: auth.user.id,
          context,
          nextPassword: body.password,
          role: body.role,
          roles: body.roles,
          targetUserId: Number.parseInt(adminUserMatch[1], 10),
          username: body.username,
        });
        sendJson(res, 200, { user });
        return;
      }

      if (method === 'DELETE' && adminUserMatch) {
        assertPermission(auth.user, 'users.edit', 'User edit permission is required');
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
        assertPermission(auth.user, 'permissions.edit', 'Permission configuration permission is required');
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

      const adminRoleMatch = normalizedPath.match(/^\/api\/admin\/roles\/([^/]+)$/);
      if (method === 'PATCH' && adminRoleMatch) {
        assertPermission(auth.user, 'roles.edit', 'Role edit permission is required');
        const body = await readJsonBody(req);
        const role = authService.updateRole({
          actorUserId: auth.user.id,
          context,
          label: body.label,
          targetRoleKey: adminRoleMatch[1],
        });
        sendJson(res, 200, { role });
        return;
      }

      if (method === 'DELETE' && adminRoleMatch) {
        assertPermission(auth.user, 'roles.edit', 'Role edit permission is required');
        const deleted = authService.deleteRole({
          actorUserId: auth.user.id,
          context,
          targetRoleKey: adminRoleMatch[1],
        });
        sendJson(res, 200, deleted);
        return;
      }

      const adminRolePermissionMatch = normalizedPath.match(/^\/api\/admin\/roles\/([^/]+)\/permissions$/);
      if (method === 'PATCH' && adminRolePermissionMatch) {
        assertPermission(auth.user, 'permissions.edit', 'Permission configuration permission is required');
        const body = await readJsonBody(req);
        const role = authService.updateRolePermissions({
          actorUserId: auth.user.id,
          context,
          permissions: body.permissions,
          targetRoleKey: adminRolePermissionMatch[1],
        });
        sendJson(res, 200, { role });
        return;
      }

      const adminRoleMemberMatch = normalizedPath.match(/^\/api\/admin\/roles\/([^/]+)\/members$/);
      if (method === 'PATCH' && adminRoleMemberMatch) {
        assertPermission(auth.user, 'roles.edit', 'Role edit permission is required');
        const body = await readJsonBody(req);
        const role = authService.updateRoleMembers({
          actorUserId: auth.user.id,
          context,
          memberReassignments: body.memberReassignments,
          memberUserIds: body.memberUserIds,
          targetRoleKey: adminRoleMemberMatch[1],
        });
        sendJson(res, 200, { role });
        return;
      }

      const adminTerminalAccessMatch = normalizedPath.match(/^\/api\/admin\/roles\/([^/]+)\/terminal-access$/);
      if (method === 'PATCH' && adminTerminalAccessMatch) {
        assertPermission(auth.user, 'permissions.edit', 'Permission configuration permission is required');
        const body = await readJsonBody(req);
        const sessions = sessionManager.updateTerminalAccess({
          actorUserId: auth.user.id,
          context,
          grants: body.grants,
          targetRoleKey: adminTerminalAccessMatch[1],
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
      await proxyEditorRequest(req, res, auth.user, url, normalizedPath);
      return;
    }

    const staticPath = resolveStaticPath(normalizedPath);
    if (serveStaticFile(res, staticPath)) {
      return;
    }

    if (isPageMethod && shouldServeClientApp(normalizedPath)) {
      serveClientApp(res);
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
  if (!url) {
    socket.destroy();
    return;
  }

  if (normalizedPath === '/ws/terminal') {
    return;
  }

  if (normalizedPath !== null && normalizedPath.startsWith('/ide/')) {
    const cookies = parseCookies(req);
    const auth = authService.authenticateRequest(cookies[config.cookieName]);
    if (!auth) {
      sendUpgradeError(socket, 401, 'UNAUTHORIZED', 'Login required');
      return;
    }

    try {
      assertPasswordChangeSatisfied(auth.user, normalizedPath);
      proxyEditorUpgrade(req, socket, head, auth.user, url, normalizedPath);
    } catch (error) {
      sendUpgradeError(socket, error.statusCode || 500, error.code || 'INTERNAL_ERROR', error.message || 'Proxy failed');
    }
    return;
  }

  const cookies = parseCookies(req);
  const auth = authService.authenticateRequest(cookies[config.cookieName]);
  if (!auth) {
    if (isTerminalProxyRequestPath(url.pathname) && !isReservedRootPath(url.pathname)) {
      sendUpgradeError(socket, 401, 'UNAUTHORIZED', 'Login required');
    } else {
      socket.destroy();
    }
    return;
  }

  try {
    if (isTerminalProxyRequestPath(url.pathname) && !isReservedRootPath(url.pathname)) {
      assertPasswordChangeSatisfied(auth.user, url.pathname);
      proxyTerminalUpgrade(req, socket, head, auth.user, url);
      return;
    }
    socket.destroy();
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

function shouldServeClientApp(urlPath) {
  if (!urlPath || urlPath === '/') {
    return true;
  }
  if (urlPath.startsWith('/api/') || urlPath.startsWith('/ide/') || urlPath.startsWith('/ws/')) {
    return false;
  }
  return path.extname(urlPath) === '';
}

function serveClientApp(res) {
  const indexPath = path.join(config.publicDir, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');
  sendHtml(res, 200, injectHtmlBaseHref(html, config.basePath));
}

function runtimeStatus() {
  const serviceProxies = db.listSystemServiceProxies().map((proxy) => ({
    proxyPath: proxy.proxyPath,
    targetUrl: proxy.targetUrl,
  }));
  return {
    editor: codeServerService.getRuntimeStatus(),
    basePath: config.basePath,
    defaultShell: config.defaultShell,
    defaultWorkdir: config.defaultWorkdir,
    maxTerminalSessionsPerUser: config.maxTerminalSessionsPerUser,
    permissionCatalog: getPermissionCatalog(),
    publicUrlPrefix: config.publicUrlPrefix || '',
    serviceProxies,
    systemWorkdirRoot: config.systemWorkdirRoot || config.defaultWorkdir,
    terminalAccessCatalog: getTerminalAccessCatalog(),
    tmuxAvailable: tmuxAdapter.isAvailable(),
    workspaceSandbox: getWorkspaceSandboxStatus(config),
  };
}

function enrichSessions(sessions) {
  const proxyGroups = new Map();
  for (const proxy of db.listTerminalServiceProxiesForSessions(sessions.map((session) => session.id))) {
    const sessionId = String(proxy.terminalSessionId || '').trim();
    if (!proxyGroups.has(sessionId)) {
      proxyGroups.set(sessionId, []);
    }
    proxyGroups.get(sessionId).push({
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    });
  }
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
      serviceProxies: proxyGroups.get(String(session.id || '').trim()) || [],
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
  const cleanup = typeof download.cleanup === 'function' ? download.cleanup : null;
  let cleaned = false;
  const finalize = () => {
    if (!cleanup || cleaned) {
      return;
    }
    cleaned = true;
    try {
      cleanup();
    } catch (error) {
      logger.warn('Failed to cleanup download artifact', { error: error.message });
    }
  };
  res.writeHead(200, {
    'Content-Disposition': buildAttachmentDisposition(download.fileName),
    'Content-Length': download.size,
    'Content-Type': 'application/octet-stream',
  });
  const stream = fs.createReadStream(download.filePath);
  stream.on('close', finalize);
  stream.on('error', finalize);
  res.on('close', finalize);
  stream.pipe(res);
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

async function proxyTerminalRequest(req, res, user, url) {
  const target = resolveSystemServiceProxyTarget(user, url.pathname);
  const upstreamTransport = target.protocol === 'https:' ? https : http;
  const headers = {
    ...req.headers,
    host: target.authority,
    'x-forwarded-host': req.headers.host || '',
    'x-forwarded-prefix': target.proxyPath,
    'x-forwarded-proto': req.headers['x-forwarded-proto'] || (config.secureCookies ? 'https' : 'http'),
  };

  const upstream = upstreamTransport.request({
    headers,
    host: target.host,
    method: req.method,
    path: buildServiceProxyUpstreamPath(url.pathname, url.search || '', target),
    port: target.port,
  }, (upstreamRes) => {
    const responseHeaders = { ...upstreamRes.headers };
    rewriteTerminalProxyLocationHeader(responseHeaders, target, url.pathname);
    res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
    upstreamRes.pipe(res);
  });

  upstream.on('error', (error) => {
    const proxyError = new Error(`开发服务代理失败: ${error.message}`);
    proxyError.statusCode = 502;
    proxyError.code = 'TERMINAL_PROXY_FAILED';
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

function proxyTerminalUpgrade(req, socket, head, user, url) {
  const target = resolveSystemServiceProxyTarget(user, url.pathname);
  const upstreamSocket = target.protocol === 'https:'
    ? tls.connect(target.port, target.host, { servername: target.host })
    : net.connect(target.port, target.host);

  socket.pause();
  upstreamSocket.once('connect', () => {
    const headers = buildUpgradeHeaders(req, target.authority);
    headers.push(['X-Forwarded-Prefix', target.proxyPath]);
    let requestText = `${req.method || 'GET'} ${buildServiceProxyUpstreamPath(url.pathname, url.search || '', target)} HTTP/${req.httpVersion}\r\n`;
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

function buildUpgradeHeaders(req, host = req.headers.host || `${config.host}:${config.port}`) {
  const headers = [];
  for (let index = 0; index < req.rawHeaders.length; index += 2) {
    const name = req.rawHeaders[index];
    const value = req.rawHeaders[index + 1];
    if (!name || name.toLowerCase() === 'host') {
      continue;
    }
    headers.push([name, value]);
  }
  headers.push(['Host', host]);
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

function rewriteTerminalProxyLocationHeader(headers, target, requestPathname) {
  const location = headers.location;
  if (!location) {
    return;
  }

  let nextLocation = location;
  if (location.startsWith('http://') || location.startsWith('https://')) {
    const parsed = new URL(location);
    if (parsed.protocol === target.protocol && parsed.host === target.authority) {
      nextLocation = remapUpstreamLocationToProxyPath(parsed.pathname, parsed.search, parsed.hash, target);
    }
  } else if (location.startsWith('/')) {
    const parsed = new URL(location, 'http://proxy.local');
    nextLocation = remapUpstreamLocationToProxyPath(parsed.pathname, parsed.search, parsed.hash, target);
  } else {
    return;
  }

  if (nextLocation.startsWith('/') && target.port === config.port && target.proxyPath && config.basePath) {
    const parsed = new URL(nextLocation, 'http://proxy.local');
    const collapsedPath = collapseProxyBasePath(parsed.pathname, target.proxyPath, config.basePath);
    if (collapsedPath) {
      nextLocation = `${collapsedPath}${parsed.search}${parsed.hash}`;
    }
  }

  headers.location = nextLocation;
}

function buildServiceProxyUpstreamPath(requestPathname, search, target) {
  const suffix = requestPathname === target.proxyPath
    ? ''
    : requestPathname.slice(target.proxyPath.length);
  const upstreamBasePath = normalizeProxyBasePath(target.upstreamBasePath);
  const nextPath = upstreamBasePath === '/'
    ? (suffix || '/')
    : `${upstreamBasePath}${suffix}`;
  return `${nextPath || '/'}${search || ''}`;
}

function remapUpstreamLocationToProxyPath(pathname, search, hash, target) {
  const mappedPath = remapUpstreamPathToProxyPath(pathname, target);
  return `${mappedPath}${search}${hash}`;
}

function remapUpstreamPathToProxyPath(pathname, target) {
  const upstreamBasePath = normalizeProxyBasePath(target.upstreamBasePath);
  if (upstreamBasePath === '/') {
    return `${target.proxyPath}${pathname === '/' ? '' : pathname}` || target.proxyPath;
  }
  if (pathname === upstreamBasePath) {
    return target.proxyPath;
  }
  if (pathname.startsWith(`${upstreamBasePath}/`)) {
    return `${target.proxyPath}${pathname.slice(upstreamBasePath.length)}`;
  }
  return pathname;
}

function normalizeProxyBasePath(value) {
  return String(value || '').replace(/\/+$/, '') || '/';
}

function hydrateMutableConfig() {
  const now = new Date().toISOString();
  const settings = db.getSystemSettings();
  if (!settings.publicUrlPrefix) {
    db.upsertSystemSetting({
      key: 'publicUrlPrefix',
      updatedAt: now,
      value: config.publicUrlPrefix || '',
    });
  }
  if (!settings.systemWorkdirRoot) {
    db.upsertSystemSetting({
      key: 'systemWorkdirRoot',
      updatedAt: now,
      value: config.systemWorkdirRoot || config.defaultWorkdir,
    });
  }
  applyStoredSettings(db.getSystemSettings());
}

function applyStoredSettings(settings) {
  const nextPublicUrlPrefix = settings.publicUrlPrefix?.value ?? config.publicUrlPrefix ?? '';
  const nextSystemWorkdirRoot = settings.systemWorkdirRoot?.value ?? config.systemWorkdirRoot ?? config.defaultWorkdir;
  config.publicUrlPrefix = normalizePublicUrlPrefix(nextPublicUrlPrefix);
  config.systemWorkdirRoot = normalizeSystemWorkdirRoot(nextSystemWorkdirRoot);
  config.defaultWorkdir = config.systemWorkdirRoot;
}

function getSystemSettingsPayload() {
  return {
    database: buildDatabaseConfigView(config),
    publicUrlPrefix: config.publicUrlPrefix || '',
    serviceProxies: db.listSystemServiceProxies().map((proxy) => ({
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    })),
    managedServiceProxies: db.listManagedServiceProxies().map((proxy) => ({
      ownerDisplayName: proxy.ownerDisplayName || '',
      ownerSessionId: proxy.ownerSessionId || '',
      ownerUsername: proxy.ownerUsername || '',
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    })),
    systemWorkdirRoot: config.systemWorkdirRoot || config.defaultWorkdir,
  };
}

function updateSystemSettings({ userId, context, publicUrlPrefix, serviceProxies, systemWorkdirRoot }) {
  const now = new Date().toISOString();
  const nextPublicUrlPrefix = publicUrlPrefix === undefined
    ? config.publicUrlPrefix
    : normalizePublicUrlPrefix(publicUrlPrefix);
  const nextServiceProxies = serviceProxies === undefined
    ? db.listManagedServiceProxies().map((proxy) => ({
      ownerSessionId: proxy.ownerSessionId || '',
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    }))
    : normalizeManagedServiceProxies(serviceProxies);
  const nextSystemWorkdirRoot = systemWorkdirRoot === undefined
    ? config.systemWorkdirRoot || config.defaultWorkdir
    : normalizeSystemWorkdirRoot(systemWorkdirRoot);

  db.upsertSystemSetting({
    key: 'publicUrlPrefix',
    updatedAt: now,
    value: nextPublicUrlPrefix,
  });
  db.upsertSystemSetting({
    key: 'systemWorkdirRoot',
    updatedAt: now,
    value: nextSystemWorkdirRoot,
  });
  db.replaceManagedServiceProxies(nextServiceProxies, now);
  applyStoredSettings(db.getSystemSettings());

  authService.writeAuditLog({
    userId,
    context,
    eventType: 'system.settings.updated',
    targetType: 'system',
    targetId: 'global',
    result: 'success',
    metadata: {
      ...getSystemSettingsPayload(),
      managedServiceProxies: nextServiceProxies,
    },
  });

  return getSystemSettingsPayload();
}

function normalizeManagedServiceProxies(input) {
  const seenPaths = new Set();
  const normalized = [];
  for (const proxy of Array.isArray(input) ? input : []) {
    const proxyPath = normalizeServiceProxyPath(proxy?.proxyPath);
    const targetUrl = normalizeServiceProxyTargetUrl(proxy?.targetUrl);
    const ownerSessionId = String(proxy?.ownerSessionId || '').trim();
    if (!proxyPath && !targetUrl && !ownerSessionId) {
      continue;
    }
    if (!proxyPath || !targetUrl) {
      const error = new Error('每条代理配置都必须同时填写代理路径和代理目标地址');
      error.statusCode = 400;
      error.code = 'SYSTEM_PROXY_CONFIG_INCOMPLETE';
      throw error;
    }
    const key = proxyPath.toLowerCase();
    if (seenPaths.has(key)) {
      const duplicate = new Error('代理路径不能重复');
      duplicate.statusCode = 400;
      duplicate.code = 'SYSTEM_PROXY_PATH_DUPLICATE';
      throw duplicate;
    }
    if (ownerSessionId && !db.getTerminalSessionById(ownerSessionId)) {
      const error = new Error('代理归属终端不存在');
      error.statusCode = 400;
      error.code = 'SYSTEM_PROXY_OWNER_INVALID';
      throw error;
    }
    seenPaths.add(key);
    normalized.push({
      ownerSessionId,
      proxyPath,
      targetUrl,
    });
  }
  return normalized;
}

function normalizePublicUrlPrefix(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    const invalid = new Error('系统对外服务 URL 前缀必须是完整的 http/https 地址');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PUBLIC_URL_INVALID';
    throw invalid;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const invalid = new Error('系统对外服务 URL 前缀必须使用 http 或 https');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PUBLIC_URL_INVALID';
    throw invalid;
  }
  return parsed.toString().replace(/\/+$/, '');
}

function normalizeSystemWorkdirRoot(value) {
  const target = path.resolve(String(value || '').trim() || config.systemWorkdirRoot || config.defaultWorkdir);
  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    if (!fs.statSync(target).isDirectory()) {
      const error = new Error('系统工作目录根必须是目录');
      error.statusCode = 400;
      error.code = 'SYSTEM_WORKDIR_ROOT_INVALID';
      throw error;
    }
  } catch (error) {
    if (error.code === 'SYSTEM_WORKDIR_ROOT_INVALID') {
      throw error;
    }
    const invalid = new Error('系统工作目录根无法创建');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_WORKDIR_ROOT_CREATE_FAILED';
    throw invalid;
  }
  return target;
}

function assertAdminUser(user) {
  if (user?.role === 'admin') {
    return;
  }
  const error = new Error('Only admin can update system settings');
  error.statusCode = 403;
  error.code = 'PERMISSION_DENIED';
  throw error;
}

function isReservedRootPath(pathname) {
  const reserved = new Set([
    '/',
    '/api',
    '/favicon.ico',
    '/healthz',
    '/ide',
    '/readyz',
    '/ws',
  ]);
  if (reserved.has(pathname)) {
    return true;
  }
  if ([...reserved].some((prefix) => prefix !== '/' && pathname.startsWith(`${prefix}/`))) {
    return true;
  }
  return Boolean(config.basePath && (pathname === config.basePath || pathname.startsWith(`${config.basePath}/`)));
}

function isTerminalProxyRequestPath(pathname) {
  return Boolean(matchSystemServiceProxyByPath(pathname));
}

function matchSystemServiceProxyByPath(pathname) {
  return matchManagedServiceProxyByPath(pathname);
}

function collapseSelfProxyBasePathAlias(pathname) {
  if (!config.basePath) {
    return null;
  }
  const matched = matchManagedServiceProxyByPath(pathname);
  if (!matched) {
    return null;
  }
  const target = parseServiceProxyTarget(matched.targetUrl);
  if (target.port !== config.port) {
    return null;
  }
  return collapseProxyBasePath(pathname, matched.proxyPath, config.basePath);
}

function matchManagedServiceProxyByPath(pathname) {
  if (!pathname || pathname === '/') {
    return null;
  }
  const candidates = db.listManagedServiceProxies()
    .filter((proxy) => matchesProxyPath(pathname, proxy.proxyPath))
    .sort((left, right) => String(right.proxyPath || '').length - String(left.proxyPath || '').length);
  return candidates[0] || null;
}

function matchesProxyPath(pathname, proxyPath) {
  const targetPath = String(proxyPath || '');
  if (!targetPath) {
    return false;
  }
  return pathname === targetPath || pathname.startsWith(`${targetPath}/`);
}

function resolveSystemServiceProxyTarget(user, pathname) {
  const matched = matchManagedServiceProxyByPath(pathname);
  if (!matched || !matched.targetUrl) {
    const error = new Error('Proxy route not found');
    error.statusCode = 404;
    error.code = 'TERMINAL_PROXY_NOT_FOUND';
    throw error;
  }

  if (matched.ownerSessionId) {
    sessionManager.getSessionAccess(user.id, matched.ownerSessionId);
  }

  const target = parseServiceProxyTarget(matched.targetUrl);
  if (target.port === config.port && isLoopbackTargetHost(target.host) && matchesProxyPath(target.pathname, matched.proxyPath)) {
    const error = new Error('代理目标不能回指当前代理路径');
    error.statusCode = 400;
    error.code = 'SYSTEM_PROXY_SELF_LOOP';
    throw error;
  }

  return {
    proxyPath: matched.proxyPath,
    targetUrl: matched.targetUrl,
    authority: target.authority,
    host: target.host,
    port: target.port,
    protocol: target.protocol,
    upstreamBasePath: target.pathname,
  };
}

function isLoopbackTargetHost(hostname) {
  const normalized = String(hostname || '').trim().toLowerCase();
  return ['127.0.0.1', '::1', 'localhost'].includes(normalized)
    || normalized === String(config.host || '').trim().toLowerCase();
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
