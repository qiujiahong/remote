const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  fullTerminalAccessPermissions,
  hasPermission,
  normalizeTerminalAccessPermissions,
  parsePermissionsJson,
  parseRoleKeysJson,
  parseTerminalAccessJson,
  stringifyTerminalAccessPermissions,
} = require('./permissions');
const { createId } = require('./security');
const { normalizeExternalServiceUrl } = require('./external-service-url');
const {
  buildLoopbackServiceProxyTargetUrl,
  normalizeServiceProxyPath,
  normalizeServiceProxyTargetPort,
  normalizeServiceProxyTargetUrl,
} = require('./service-proxy-config');
const { resolveWorkspacePath, resolveWorkspaceRoot } = require('./workspace-paths');
const { cleanupWorkspaceSandbox, prepareWorkspaceSandbox } = require('./workspace-sandbox');

class TerminalSessionManager {
  constructor({ db, tmuxAdapter, authService, config, logger, lifecycleHooks = {} }) {
    this.db = db;
    this.tmuxAdapter = tmuxAdapter;
    this.authService = authService;
    this.config = config;
    this.lifecycleHooks = lifecycleHooks;
    this.logger = logger;
    this.liveConnections = new Map();
  }

  listSessions(userId) {
    const viewer = this.db.getUserById?.(userId);
    assertWorkspaceSessionsViewPermission(viewer);
    if (viewer?.role === 'admin') {
      return this.db.listAllTerminalSessions()
        .map((session) => {
          const reconciled = this.reconcileSessionState(session);
          return {
            ...reconciled,
            access: {
              isOwner: session.ownerUserId === userId,
              shared: session.ownerUserId !== userId,
              permissions: fullTerminalAccessPermissions(),
            },
          };
        })
        .sort(compareSessionsByCreatedAtDesc);
    }

    const viewerRoleKeys = getNonAdminRoleKeys(viewer);
    const sessions = [];
    const ownedSessions = this.db.listTerminalSessionsForUser(userId);
    const ownedSessionIds = new Set();

    for (const session of ownedSessions) {
      ownedSessionIds.add(session.id);
      sessions.push({
        ...session,
        access: {
          isOwner: true,
          shared: false,
          permissions: fullTerminalAccessPermissions(),
        },
      });
    }

    const grantsBySessionId = new Map();
    for (const grant of this.db.listTerminalRoleAccessGrantsForRoles(viewerRoleKeys)) {
      const permissions = mergeTerminalAccessPermissions(
        grantsBySessionId.get(grant.terminalSessionId),
        parseTerminalAccessJson(grant.permissionsJson),
      );
      if (hasAnyTerminalAccess(permissions)) {
        grantsBySessionId.set(grant.terminalSessionId, permissions);
      }
    }

    for (const [terminalSessionId, permissions] of grantsBySessionId.entries()) {
      if (ownedSessionIds.has(terminalSessionId)) {
        continue;
      }
      const session = this.db.getTerminalSessionById(terminalSessionId);
      if (!session) {
        continue;
      }
      sessions.push({
        ...session,
        access: {
          isOwner: false,
          shared: true,
          permissions,
        },
      });
    }

    return sessions
      .map((session) => {
        const reconciled = this.reconcileSessionState(session);
        return {
          ...reconciled,
          access: session.access,
        };
      })
      .sort(compareSessionsByCreatedAtDesc);
  }

  listSessionsForPermissionConfig(targetRoleKey) {
    const role = this.db.getRoleByKey?.(targetRoleKey);
    if (!role || targetRoleKey === 'admin') {
      const error = new Error('Role not found');
      error.statusCode = 404;
      error.code = 'ROLE_NOT_FOUND';
      throw error;
    }

    const grantsBySessionId = new Map(
      this.db.listTerminalRoleAccessGrantsForRole(targetRoleKey)
        .map((grant) => [grant.terminalSessionId, parseTerminalAccessJson(grant.permissionsJson)]),
    );

    return this.db.listAllTerminalSessions()
      .map((session) => {
        const reconciled = this.reconcileSessionState(session);
        const permissions = normalizeTerminalAccessPermissions(grantsBySessionId.get(session.id));
        return {
          ...reconciled,
          ownerUsername: session.ownerUsername,
          access: {
            isOwner: false,
            shared: hasAnyTerminalAccess(permissions),
            permissions,
          },
        };
      })
      .sort(compareSessionsByCreatedAtDesc);
  }

  updateTerminalAccess({ actorUserId, targetRoleKey, grants, context }) {
    const targetRole = this.db.getRoleByKey?.(targetRoleKey);
    if (!targetRole || targetRoleKey === 'admin') {
      const error = new Error('Role not found');
      error.statusCode = 404;
      error.code = 'ROLE_NOT_FOUND';
      throw error;
    }

    const nextGrants = new Map();
    for (const grant of Array.isArray(grants) ? grants : []) {
      const sessionId = String(grant?.sessionId || '').trim();
      if (!sessionId) {
        continue;
      }

      const session = this.db.getTerminalSessionById(sessionId);
      if (!session) {
        const error = new Error('Terminal session not found');
        error.statusCode = 404;
        error.code = 'SESSION_NOT_FOUND';
        throw error;
      }

      const permissions = normalizeTerminalAccessPermissions(grant.permissions);
      nextGrants.set(sessionId, hasAnyTerminalAccess(permissions) ? permissions : null);
    }

    const existingGrants = this.db.listTerminalRoleAccessGrantsForRole(targetRoleKey);
    const now = new Date().toISOString();

    for (const grant of existingGrants) {
      const nextPermissions = nextGrants.get(grant.terminalSessionId);
      if (nextPermissions) {
        continue;
      }
      this.db.deleteTerminalRoleAccessGrant(grant.terminalSessionId, targetRoleKey);
    }

    for (const [sessionId, permissions] of nextGrants.entries()) {
      if (!permissions) {
        this.db.deleteTerminalRoleAccessGrant(sessionId, targetRoleKey);
        continue;
      }

      this.db.upsertTerminalRoleAccessGrant({
        terminalSessionId: sessionId,
        roleKey: targetRoleKey,
        permissionsJson: stringifyTerminalAccessPermissions(permissions),
        createdAt: now,
        updatedAt: now,
      });
    }

    this.authService.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'terminal.access.updated',
      targetType: 'role',
      targetId: targetRoleKey,
      result: 'success',
      metadata: {
        roleKey: targetRoleKey,
        sessionCount: [...nextGrants.values()].filter(Boolean).length,
      },
    });

    return this.listSessionsForPermissionConfig(targetRoleKey);
  }

  createSession({
    userId,
    displayName,
    cwd,
    shell,
    runtimeMode,
    startupCommand,
    externalServiceUrl,
    proxyPath,
    proxyPort,
    serviceProxies,
    context,
  }) {
    if (!this.tmuxAdapter.isAvailable()) {
      const error = new Error('tmux is not available');
      error.statusCode = 503;
      error.code = 'TMUX_UNAVAILABLE';
      throw error;
    }

    const activeCount = this.db.countActiveTerminalSessions(userId);
    if (activeCount >= this.config.maxTerminalSessionsPerUser) {
      const error = new Error('Terminal session limit reached');
      error.statusCode = 400;
      error.code = 'TERMINAL_LIMIT_REACHED';
      throw error;
    }

    const resolvedCwd = resolveExistingDirectory(cwd || this.config.systemWorkdirRoot || this.config.defaultWorkdir, {
      fallback: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
      workspaceRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    });
    const resolvedShell = shell || this.config.defaultShell;
    const resolvedRuntimeMode = normalizeRuntimeMode(runtimeMode);
    const nextDisplayName = normalizeSessionDisplayName(displayName || path.basename(resolvedCwd) || 'terminal');
    const nextExternalServiceUrl = normalizeExternalServiceUrl(externalServiceUrl);
    const nextServiceProxies = normalizeServiceProxies(serviceProxies, { proxyPath, proxyPort });
    const primaryProxy = nextServiceProxies[0] || { proxyPath: '', targetUrl: '' };
    this.assertUniqueDisplayName(userId, nextDisplayName);
    this.assertUniqueServiceProxies(nextServiceProxies);
    const id = createId();
    const tmuxSessionName = `rda-${id}`;
    const now = new Date().toISOString();
    let created = false;

    try {
      this.db.createTerminalSession({
        id,
        ownerUserId: userId,
        displayName: nextDisplayName,
        status: 'CREATING',
        cwd: resolvedCwd,
        shell: resolvedShell,
        runtimeMode: resolvedRuntimeMode,
        startupCommand: String(startupCommand || ''),
        externalServiceUrl: nextExternalServiceUrl,
        proxyPath: primaryProxy.proxyPath,
        proxyPort: extractProxyPortFromTargetUrl(primaryProxy.targetUrl),
        platform: os.platform(),
        tmuxSessionName,
        createdAt: now,
      });
      created = true;
      this.db.replaceTerminalServiceProxies(id, nextServiceProxies, now);
    } catch (error) {
      if (created && this.db.getTerminalSessionById(id)) {
        this.db.deleteTerminalSession(id);
      }
      throw normalizeTerminalSessionWriteError(error);
    }

    try {
      this.startTerminalProcess(this.db.getTerminalSessionById(id));
      this.authService.writeAuditLog({
        userId,
        context,
        eventType: 'terminal.session.created',
        targetType: 'terminal_session',
        targetId: id,
        result: 'success',
        metadata: {
          cwd: resolvedCwd,
          displayName: nextDisplayName,
          shell: resolvedShell,
          runtimeMode: resolvedRuntimeMode,
          startupCommand: String(startupCommand || ''),
          externalServiceUrl: nextExternalServiceUrl,
          proxyPath: primaryProxy.proxyPath,
          targetUrl: primaryProxy.targetUrl,
          serviceProxies: nextServiceProxies,
        },
      });
    } catch (error) {
      this.cleanupSessionRuntime(this.db.getTerminalSessionById(id));
      this.db.updateTerminalSessionState(id, {
        status: 'ERROR',
        closedAt: now,
        exitReason: error.message,
      });
      throw error;
    }

    return this.db.getTerminalSessionById(id);
  }

  updateSessionConfig({
    userId,
    sessionId,
    displayName,
    cwd,
    shell,
    runtimeMode,
    startupCommand,
    externalServiceUrl,
    proxyPath,
    proxyPort,
    serviceProxies,
    context,
  }) {
    const session = this.reconcileSessionState(this.assertSessionPermission(userId, sessionId, 'terminal.configure'));
    if (session.status === 'RUNNING') {
      const error = new Error('Please detach from the terminal before editing its config');
      error.statusCode = 400;
      error.code = 'SESSION_CONFIG_REQUIRES_DETACH';
      throw error;
    }

    const resolvedCwd = resolveExistingDirectory(cwd || session.cwd || this.config.systemWorkdirRoot || this.config.defaultWorkdir, {
      fallback: session.cwd || this.config.systemWorkdirRoot || this.config.defaultWorkdir,
      workspaceRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    });
    const resolvedShell = shell || session.shell || this.config.defaultShell;
    const resolvedRuntimeMode = normalizeRuntimeMode(runtimeMode || session.runtimeMode);
    const nextDisplayName = normalizeSessionDisplayName(displayName || path.basename(resolvedCwd) || session.displayName || 'terminal');
    const nextStartupCommand = String(startupCommand || '');
    const nextExternalServiceUrl = normalizeExternalServiceUrl(externalServiceUrl);
    const nextServiceProxies = normalizeServiceProxies(serviceProxies, { proxyPath, proxyPort });
    const primaryProxy = nextServiceProxies[0] || { proxyPath: '', targetUrl: '' };
    this.assertUniqueDisplayName(session.ownerUserId, nextDisplayName, session.id);
    this.assertUniqueServiceProxies(nextServiceProxies, session.id);

    try {
      this.db.updateTerminalSessionState(session.id, {
        displayName: nextDisplayName,
        cwd: resolvedCwd,
        shell: resolvedShell,
        runtimeMode: resolvedRuntimeMode,
        startupCommand: nextStartupCommand,
        externalServiceUrl: nextExternalServiceUrl,
        proxyPath: primaryProxy.proxyPath,
        proxyPort: extractProxyPortFromTargetUrl(primaryProxy.targetUrl),
      });
      this.db.replaceTerminalServiceProxies(session.id, nextServiceProxies, new Date().toISOString());
    } catch (error) {
      throw normalizeTerminalSessionWriteError(error);
    }

    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.config_updated',
      targetType: 'terminal_session',
      targetId: session.id,
      result: 'success',
      metadata: {
        cwd: resolvedCwd,
        shell: resolvedShell,
        runtimeMode: resolvedRuntimeMode,
        startupCommand: nextStartupCommand,
        externalServiceUrl: nextExternalServiceUrl,
        proxyPath: primaryProxy.proxyPath,
        targetUrl: primaryProxy.targetUrl,
        serviceProxies: nextServiceProxies,
      },
    });

    return this.db.getTerminalSessionById(session.id);
  }

  restartSession({ userId, sessionId, context }) {
    const session = this.reconcileSessionState(this.assertSessionPermission(userId, sessionId, 'terminal.lifecycle'));
    if (!['EXITED', 'ERROR'].includes(session.status)) {
      return session;
    }

    this.db.updateTerminalSessionState(session.id, {
      status: 'CREATING',
      activeConnectionCount: 0,
      closedAt: null,
      exitReason: null,
      lastAttachedAt: null,
    });

    try {
      this.startTerminalProcess(this.db.getTerminalSessionById(session.id));
      this.authService.writeAuditLog({
        userId,
        context,
        eventType: 'terminal.session.restarted',
        targetType: 'terminal_session',
        targetId: session.id,
        result: 'success',
      });
      return this.db.getTerminalSessionById(session.id);
    } catch (error) {
      this.cleanupSessionRuntime(this.db.getTerminalSessionById(session.id));
      this.db.updateTerminalSessionState(session.id, {
        status: 'ERROR',
        closedAt: new Date().toISOString(),
        exitReason: error.message,
      });
      throw error;
    }
  }

  createAttachToken({ userId, sessionId, context }) {
    const session = this.assertSessionPermission(userId, sessionId, 'terminal.connect');
    const reconciled = this.reconcileSessionState(session);
    if (reconciled.status === 'EXITED' || reconciled.status === 'ERROR') {
      const error = new Error('Terminal session is not attachable');
      error.statusCode = 400;
      error.code = 'SESSION_NOT_ATTACHABLE';
      throw error;
    }

    return this.authService.createAttachToken({
      userId,
      terminalSessionId: sessionId,
      context,
    });
  }

  getCurrentWorkingDirectory({ userId, sessionId }) {
    const session = this.reconcileSessionState(this.assertSessionAnyPermission(
      userId,
      sessionId,
      ['terminal.connect', 'files.view', 'terminal.editor'],
    ));
    if (['EXITED', 'ERROR'].includes(session.status)) {
      const error = new Error('Terminal session already ended');
      error.statusCode = 410;
      error.code = 'SESSION_EXITED';
      throw error;
    }

    const workspaceRoot = resolveWorkspaceRoot(session.cwd || this.config.systemWorkdirRoot || this.config.defaultWorkdir);
    let currentPath = workspaceRoot;
    try {
      const paneId = this.tmuxAdapter.getPrimaryPaneId(session.tmuxSessionName);
      currentPath = this.tmuxAdapter.getPaneCurrentPath(paneId) || workspaceRoot;
    } catch (error) {
      currentPath = workspaceRoot;
    }

    try {
      currentPath = resolveWorkspacePath(currentPath, workspaceRoot);
    } catch (error) {
      currentPath = workspaceRoot;
    }

    return {
      currentPath,
      rootPath: workspaceRoot,
      sessionId: session.id,
    };
  }

  closeSession({ userId, sessionId, context }) {
    const session = this.assertSessionPermission(userId, sessionId, 'terminal.lifecycle');
    this.db.updateTerminalSessionState(session.id, {
      status: 'CLOSING',
    });

    const liveConnections = this.liveConnections.get(session.id) || new Map();
    for (const connection of liveConnections.values()) {
      connection.close();
    }

    if (this.tmuxAdapter.hasSession(session.tmuxSessionName)) {
      this.tmuxAdapter.killSession(session.tmuxSessionName);
    }

    this.db.updateTerminalSessionState(session.id, {
      status: 'EXITED',
      activeConnectionCount: 0,
      closedAt: new Date().toISOString(),
      exitReason: 'closed_by_user',
    });
    this.cleanupSessionRuntime(session);
    this.notifySessionTerminated(this.db.getTerminalSessionById(session.id), 'closed_by_user');

    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.closed',
      targetType: 'terminal_session',
      targetId: session.id,
      result: 'success',
    });
  }

  deleteSession({ userId, sessionId, context }) {
    const session = this.reconcileSessionState(this.assertSessionPermission(userId, sessionId, 'terminal.delete'));
    if (!['EXITED', 'ERROR'].includes(session.status)) {
      const error = new Error('Please end the terminal before deleting it');
      error.statusCode = 400;
      error.code = 'SESSION_DELETE_REQUIRES_EXIT';
      throw error;
    }

    this.cleanupSessionRuntime(session);
    this.db.deleteTerminalSession(session.id);
    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.deleted',
      targetType: 'terminal_session',
      targetId: session.id,
      result: 'success',
    });
  }

  openLiveConnection({ userId, sessionId, cols, rows, context, onData, onExit, onError }) {
    const session = this.reconcileSessionState(this.assertSessionPermission(userId, sessionId, 'terminal.connect'));
    if (session.status === 'EXITED' || session.status === 'ERROR') {
      const error = new Error('Terminal session already exited');
      error.statusCode = 410;
      error.code = 'SESSION_EXITED';
      throw error;
    }

    const paneId = this.tmuxAdapter.getPrimaryPaneId(session.tmuxSessionName);
    const snapshot = this.tmuxAdapter.capturePane(paneId, 2000);
    const connectionId = createId();
    let terminatedByCaller = false;
    const controlClient = this.tmuxAdapter.startControlClient({
      sessionName: session.tmuxSessionName,
      paneId,
      cols,
      rows,
      onData,
      onError,
      onExit: (code) => {
        if (terminatedByCaller) {
          return;
        }
        this.handleConnectionClosed(session.id, {
          updateExitState: !this.tmuxAdapter.hasSession(session.tmuxSessionName),
          exitCode: code,
        });
        this.unregisterConnection(session.id, connectionId);
        onExit?.(code);
      },
    });

    this.registerConnection(session.id, connectionId, controlClient);

    this.incrementConnectionCount(session.id, true);
    this.db.updateTerminalSessionState(session.id, {
      lastAttachedAt: new Date().toISOString(),
    });

    this.authService.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.bridge_opened',
      targetType: 'terminal_session',
      targetId: session.id,
      result: 'success',
    });

    let closed = false;
    return {
      snapshot,
      session: this.db.getTerminalSessionById(session.id),
      resize: (nextCols, nextRows) => controlClient.resize(nextCols, nextRows),
      writeInput: (data) => controlClient.writeInput(data),
      close: () => {
        if (closed) {
          return;
        }
        closed = true;
        terminatedByCaller = true;
        controlClient.close();
        this.unregisterConnection(session.id, connectionId);
        this.handleConnectionClosed(session.id, {
          updateExitState: false,
        });
      },
    };
  }

  assertOwnedSession(userId, sessionId) {
    const session = this.db.getTerminalSessionById(sessionId);
    if (!session || session.ownerUserId !== userId) {
      const error = new Error('Terminal session not found');
      error.statusCode = 404;
      error.code = 'SESSION_NOT_FOUND';
      throw error;
    }

    return session;
  }

  getSessionAccess(userId, sessionId) {
    const viewer = this.db.getUserById?.(userId);
    assertWorkspaceSessionsViewPermission(viewer);

    const session = this.db.getTerminalSessionById(sessionId);
    if (!session) {
      const error = new Error('Terminal session not found');
      error.statusCode = 404;
      error.code = 'SESSION_NOT_FOUND';
      throw error;
    }

    if (viewer?.role === 'admin') {
      return {
        session,
        access: {
          isOwner: session.ownerUserId === userId,
          shared: session.ownerUserId !== userId,
          permissions: fullTerminalAccessPermissions(),
        },
      };
    }

    if (session.ownerUserId === userId) {
      return {
        session,
        access: {
          isOwner: true,
          shared: false,
          permissions: fullTerminalAccessPermissions(),
        },
      };
    }

    const grants = this.db.listTerminalRoleAccessGrantsForSessionAndRoles(sessionId, getNonAdminRoleKeys(viewer));
    if (grants.length === 0) {
      const error = new Error('Terminal session not found');
      error.statusCode = 404;
      error.code = 'SESSION_NOT_FOUND';
      throw error;
    }

    const permissions = grants.reduce(
      (currentPermissions, grant) => mergeTerminalAccessPermissions(currentPermissions, parseTerminalAccessJson(grant.permissionsJson)),
      null,
    );
    if (!hasAnyTerminalAccess(permissions)) {
      const error = new Error('Terminal session not found');
      error.statusCode = 404;
      error.code = 'SESSION_NOT_FOUND';
      throw error;
    }

    return {
      session,
      access: {
        isOwner: false,
        shared: true,
        permissions,
      },
    };
  }

  assertSessionPermission(userId, sessionId, permissionKey) {
    const { session, access } = this.getSessionAccess(userId, sessionId);
    if (!permissionKey || access.isOwner || access.permissions?.[permissionKey]) {
      return session;
    }

    const error = new Error('Permission denied for this terminal');
    error.statusCode = 403;
    error.code = 'PERMISSION_DENIED';
    throw error;
  }

  assertSessionAnyPermission(userId, sessionId, permissionKeys) {
    const { session, access } = this.getSessionAccess(userId, sessionId);
    if (access.isOwner || (Array.isArray(permissionKeys) && permissionKeys.some((permissionKey) => access.permissions?.[permissionKey]))) {
      return session;
    }

    const error = new Error('Permission denied for this terminal');
    error.statusCode = 403;
    error.code = 'PERMISSION_DENIED';
    throw error;
  }

  reconcileSessionState(session) {
    if (!session || ['EXITED', 'ERROR'].includes(session.status)) {
      return session;
    }

    const exists = this.tmuxAdapter.hasSession(session.tmuxSessionName);
    if (!exists) {
      this.db.updateTerminalSessionState(session.id, {
        status: 'EXITED',
        activeConnectionCount: 0,
        closedAt: new Date().toISOString(),
        exitReason: session.exitReason || 'shell_exited',
      });
      return this.db.getTerminalSessionById(session.id);
    }

    const nextStatus = session.activeConnectionCount > 0 ? 'RUNNING' : 'DETACHED';
    if (session.status !== nextStatus) {
      this.db.updateTerminalSessionState(session.id, { status: nextStatus });
      return this.db.getTerminalSessionById(session.id);
    }

    return session;
  }

  incrementConnectionCount(sessionId, increment) {
    const current = this.db.getTerminalSessionById(sessionId);
    const nextCount = Math.max(0, (current.activeConnectionCount || 0) + (increment ? 1 : -1));
    this.db.updateTerminalSessionState(sessionId, {
      activeConnectionCount: nextCount,
      status: nextCount > 0 ? 'RUNNING' : 'DETACHED',
    });
  }

  handleConnectionClosed(sessionId, { updateExitState, exitCode }) {
    const current = this.db.getTerminalSessionById(sessionId);
    if (!current) {
      return;
    }

    if (current.activeConnectionCount > 0) {
      this.incrementConnectionCount(sessionId, false);
    }

    if (updateExitState) {
      this.db.updateTerminalSessionState(sessionId, {
        status: 'EXITED',
        activeConnectionCount: 0,
        closedAt: new Date().toISOString(),
        exitReason: exitCode === 0 ? 'shell_exited' : `shell_exited_${exitCode}`,
      });
      const updatedSession = this.db.getTerminalSessionById(sessionId);
      this.cleanupSessionRuntime(updatedSession);
      this.notifySessionTerminated(updatedSession, exitCode === 0 ? 'shell_exited' : `shell_exited_${exitCode}`);
    }
  }

  registerConnection(sessionId, connectionId, controlClient) {
    const connections = this.liveConnections.get(sessionId) || new Map();
    connections.set(connectionId, controlClient);
    this.liveConnections.set(sessionId, connections);
  }

  unregisterConnection(sessionId, connectionId) {
    const connections = this.liveConnections.get(sessionId);
    if (!connections) {
      return;
    }

    connections.delete(connectionId);
    if (connections.size === 0) {
      this.liveConnections.delete(sessionId);
    }
  }

  startTerminalProcess(session) {
    const sandbox = prepareWorkspaceSandbox({
      config: this.config,
      sessionId: session.id,
      shellPath: session.shell,
      runtimeMode: session.runtimeMode,
      workspaceRoot: session.cwd,
    });

    this.tmuxAdapter.createSession({
      command: sandbox?.command || session.shell,
      sessionName: session.tmuxSessionName,
      cwd: session.cwd,
      environment: sandbox?.environment || {},
      shell: session.shell,
      startupCommand: session.startupCommand,
    });

    this.db.updateTerminalSessionState(session.id, {
      status: 'DETACHED',
      activeConnectionCount: 0,
    });
  }

  notifySessionTerminated(session, reason) {
    try {
      this.lifecycleHooks.onSessionTerminated?.(session, reason);
    } catch (error) {
      this.logger.warn('Session termination hook failed', {
        error: error.message,
        reason,
        sessionId: session?.id,
      });
    }
  }

  cleanupSessionRuntime(session) {
    if (!session) {
      return;
    }

    cleanupWorkspaceSandbox({
      config: this.config,
      sessionId: session.id,
      workspaceRoot: session.cwd,
    });
  }

  assertUniqueDisplayName(userId, displayName, excludeSessionId = null) {
    const conflict = this.db.getTerminalSessionByOwnerAndName?.(userId, displayName, excludeSessionId);
    if (!conflict) {
      return;
    }

    const error = new Error('终端名称已存在');
    error.statusCode = 409;
    error.code = 'TERMINAL_NAME_CONFLICT';
    throw error;
  }

  assertUniqueServiceProxies(serviceProxies, excludeSessionId = null) {
    const seenPaths = new Set();
    for (const proxy of Array.isArray(serviceProxies) ? serviceProxies : []) {
      if (!proxy?.proxyPath) {
        continue;
      }
      const key = proxy.proxyPath.toLowerCase();
      if (seenPaths.has(key)) {
        const duplicate = new Error('代理路径不能重复');
        duplicate.statusCode = 400;
        duplicate.code = 'TERMINAL_PROXY_PATH_DUPLICATE';
        throw duplicate;
      }
      seenPaths.add(key);

      const conflict = this.db.getManagedServiceProxyByPath?.(proxy.proxyPath);
      if (!conflict || String(conflict.ownerSessionId || conflict.terminalSessionId || conflict.sessionId || '') === String(excludeSessionId || '')) {
        continue;
      }

      const error = new Error('代理路径已存在');
      error.statusCode = 409;
      error.code = 'TERMINAL_PROXY_PATH_CONFLICT';
      throw error;
    }
  }
}

function resolveExistingDirectory(candidate, { fallback, workspaceRoot } = {}) {
  const rootPath = workspaceRoot ? path.resolve(workspaceRoot) : path.resolve(fallback || candidate || '/');
  const target = path.resolve(candidate || fallback || rootPath);
  try {
    if (!fs.existsSync(rootPath)) {
      fs.mkdirSync(rootPath, { recursive: true });
    }
    if (!fs.statSync(rootPath).isDirectory()) {
      const rootError = new Error(`Working directory root is not a directory: ${rootPath}`);
      rootError.statusCode = 400;
      rootError.code = 'WORKDIR_ROOT_NOT_DIRECTORY';
      throw rootError;
    }

    const managedTarget = resolveWorkspacePath(target, rootPath);
    if (!fs.existsSync(managedTarget)) {
      fs.mkdirSync(managedTarget, { recursive: true });
    }
    if (fs.statSync(managedTarget).isDirectory()) {
      return managedTarget;
    }
    const directoryError = new Error(`Working directory is not a directory: ${managedTarget}`);
    directoryError.statusCode = 400;
    directoryError.code = 'WORKDIR_NOT_DIRECTORY';
    throw directoryError;
  } catch (error) {
    if (error.code === 'WORKDIR_NOT_DIRECTORY' || error.code === 'WORKDIR_ROOT_NOT_DIRECTORY' || error.code === 'WORKSPACE_PATH_FORBIDDEN') {
      throw error;
    }
    const mkdirError = new Error(`Working directory could not be created: ${target}`);
    mkdirError.statusCode = 400;
    mkdirError.code = 'WORKDIR_CREATE_FAILED';
    throw mkdirError;
  }
  return path.resolve(fallback || rootPath);
}

function hasAnyTerminalAccess(permissions) {
  return Object.values(permissions || {}).some(Boolean);
}

function assertWorkspaceSessionsViewPermission(user) {
  if (hasWorkspaceSessionsViewPermission(user)) {
    return;
  }

  const error = new Error('Workspace session view permission is required');
  error.statusCode = 403;
  error.code = 'PERMISSION_DENIED';
  throw error;
}

function hasWorkspaceSessionsViewPermission(user) {
  if (!user) {
    return false;
  }
  if (user.permissionsJson !== undefined && user.permissions === undefined) {
    const permissions = parsePermissionsJson(user.permissionsJson, user.role || 'member');
    return Boolean(permissions['workspace.sessions.view']);
  }
  return hasPermission(user, 'workspace.sessions.view');
}

function mergeTerminalAccessPermissions(currentPermissions, nextPermissions) {
  const merged = normalizeTerminalAccessPermissions(currentPermissions || {});
  for (const [permissionKey, enabled] of Object.entries(normalizeTerminalAccessPermissions(nextPermissions || {}))) {
    merged[permissionKey] = Boolean(merged[permissionKey] || enabled);
  }
  return merged;
}

function getNonAdminRoleKeys(user) {
  return parseRoleKeysJson(user?.roleKeysJson, user?.role).filter((roleKey) => roleKey !== 'admin');
}

function compareSessionsByCreatedAtDesc(left, right) {
  return Date.parse(right.createdAt || 0) - Date.parse(left.createdAt || 0);
}

function normalizeRuntimeMode(runtimeMode) {
  return 'tooling';
}

function normalizeSessionDisplayName(displayName) {
  return String(displayName || '').trim() || 'terminal';
}

function normalizeTerminalSessionWriteError(error) {
  if (String(error?.message || '').includes('idx_terminal_sessions_owner_display_name_nocase')
    || String(error?.message || '').includes('UNIQUE constraint failed: terminal_sessions.owner_user_id, terminal_sessions.display_name')) {
    const conflict = new Error('终端名称已存在');
    conflict.statusCode = 409;
    conflict.code = 'TERMINAL_NAME_CONFLICT';
    return conflict;
  }

  if (String(error?.message || '').includes('idx_terminal_sessions_proxy_path_nocase')
    || String(error?.message || '').includes('idx_terminal_service_proxies_path_nocase')
    || String(error?.message || '').includes('idx_system_service_proxies_path_nocase')
    || String(error?.message || '').includes('UNIQUE constraint failed: terminal_sessions.proxy_path')
    || String(error?.message || '').includes('UNIQUE constraint failed: terminal_service_proxies.proxy_path')
    || String(error?.message || '').includes('UNIQUE constraint failed: system_service_proxies.proxy_path')) {
    const conflict = new Error('代理路径已存在');
    conflict.statusCode = 409;
    conflict.code = 'TERMINAL_PROXY_PATH_CONFLICT';
    return conflict;
  }

  return error;
}

function normalizeProxyPort(value) {
  return normalizeServiceProxyTargetPort(value);
}

function normalizeProxyPath(value) {
  try {
    return normalizeServiceProxyPath(value);
  } catch (error) {
    const invalid = new Error(error.message || '代理路径不合法');
    invalid.statusCode = 400;
    invalid.code = 'TERMINAL_PROXY_PATH_INVALID';
    throw invalid;
  }
}

function normalizeProxyTargetUrl(value) {
  try {
    return normalizeServiceProxyTargetUrl(value);
  } catch (error) {
    const invalid = new Error(error.message || '代理目标地址不合法');
    invalid.statusCode = 400;
    invalid.code = 'TERMINAL_PROXY_TARGET_INVALID';
    throw invalid;
  }
}

function normalizeServiceProxies(serviceProxies, legacyProxy = {}) {
  const source = Array.isArray(serviceProxies) && serviceProxies.length > 0
    ? serviceProxies
    : ((legacyProxy.proxyPath || legacyProxy.proxyPort || legacyProxy.targetUrl)
      ? [{ proxyPath: legacyProxy.proxyPath, proxyPort: legacyProxy.proxyPort, targetUrl: legacyProxy.targetUrl }]
      : []);

  const normalized = [];
  for (const proxy of source) {
    const nextProxyPath = normalizeProxyPath(proxy?.proxyPath);
    const nextTargetUrl = proxy?.targetUrl
      ? normalizeProxyTargetUrl(proxy.targetUrl)
      : buildLoopbackServiceProxyTargetUrl({
        proxyPath: nextProxyPath,
        proxyPort: normalizeProxyPort(proxy?.proxyPort),
      });
    if (!nextProxyPath && !nextTargetUrl) {
      continue;
    }
    if (!nextProxyPath || !nextTargetUrl) {
      const error = new Error('每条代理配置都必须同时填写代理路径和代理目标地址');
      error.statusCode = 400;
      error.code = 'TERMINAL_PROXY_CONFIG_INCOMPLETE';
      throw error;
    }
    normalized.push({
      proxyPath: nextProxyPath,
      targetUrl: nextTargetUrl,
    });
  }
  return normalized;
}

function extractProxyPortFromTargetUrl(targetUrl) {
  const raw = String(targetUrl || '').trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    const explicitPort = Number.parseInt(parsed.port || '', 10);
    if (Number.isInteger(explicitPort) && explicitPort >= 1 && explicitPort <= 65535) {
      return explicitPort;
    }
    if (parsed.protocol === 'https:') {
      return 443;
    }
    if (parsed.protocol === 'http:') {
      return 80;
    }
  } catch (error) {
    return null;
  }
  return null;
}

module.exports = {
  TerminalSessionManager,
};
