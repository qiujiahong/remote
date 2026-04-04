const path = require('node:path');
const { parsePermissionsJson } = require('./permissions');

class ConfigBundleService {
  constructor({ authService, config, db, sessionManager, updateSystemSettings }) {
    this.authService = authService;
    this.config = config;
    this.db = db;
    this.sessionManager = sessionManager;
    this.updateSystemSettings = updateSystemSettings;
  }

  buildExportBundle({ sessionIds = [], userId }) {
    const grantedSessionIds = new Set((Array.isArray(sessionIds) ? sessionIds : []).map((sessionId) => String(sessionId || '').trim()).filter(Boolean));
    const selectedSessions = [];
    for (const sessionId of grantedSessionIds) {
      const session = this.sessionManager.getSessionAccess(userId, sessionId).session;
      selectedSessions.push({
        cwd: session.cwd,
        displayName: session.displayName,
        proxyPath: session.proxyPath || '',
        proxyPort: session.proxyPort ?? null,
        runtimeMode: 'tooling',
        shell: session.shell,
        startupCommand: session.startupCommand || '',
      });
    }

    return {
      app: 'Remote Dev Assistant',
      exportedAt: new Date().toISOString(),
      schemaVersion: 1,
      sessions: selectedSessions,
      settings: {
        publicUrlPrefix: this.config.publicUrlPrefix || '',
        systemWorkdirRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
      },
      roles: this.authService.listRoles().map((role) => ({
        key: role.key,
        label: role.label,
        permissions: role.permissions,
      })),
    };
  }

  analyzeImport({ bundle, userId }) {
    const normalizedBundle = normalizeBundle(bundle);
    const currentSettings = {
      publicUrlPrefix: this.config.publicUrlPrefix || '',
      systemWorkdirRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    };
    const roles = normalizedBundle.roles.map((role) => analyzeRoleConflict(this.db.getRoleByKey(role.key), role));
    const sessions = normalizedBundle.sessions.map((session, index) => {
      const importId = `session-${index + 1}`;
      const existingByName = this.db.getTerminalSessionByOwnerAndName(userId, session.displayName);
      const existingByProxy = session.proxyPath ? this.db.getTerminalSessionByProxyPath(session.proxyPath) : null;
      const projectedCwd = projectImportedCwd({
        currentRoot: currentSettings.systemWorkdirRoot,
        importedCwd: session.cwd,
        importedRoot: normalizedBundle.settings.systemWorkdirRoot,
      });
      const identical = existingByName
        ? isSessionEquivalent(existingByName, { ...session, cwd: projectedCwd })
        : false;
      const proxyPathConflict = existingByProxy
        && String(existingByProxy.id) !== String(existingByName?.id || '')
        && !identical;

      return {
        action: identical ? 'ignore' : existingByName || proxyPathConflict ? 'skip' : 'create',
        displayName: session.displayName,
        existingDisplayName: existingByName?.displayName || '',
        existingProxyPath: proxyPathConflict ? existingByProxy?.proxyPath || session.proxyPath : '',
        identical,
        importId,
        projectedCwd,
        proxyPath: session.proxyPath || '',
        requiresChoice: !identical && Boolean(existingByName || proxyPathConflict),
      };
    });

    return {
      analysis: {
        roles,
        sessions,
        settings: [
          buildSettingAnalysis('publicUrlPrefix', '系统对外服务 URL 前缀地址', currentSettings.publicUrlPrefix, normalizedBundle.settings.publicUrlPrefix),
          buildSettingAnalysis('systemWorkdirRoot', '系统工作目录根目录', currentSettings.systemWorkdirRoot, normalizedBundle.settings.systemWorkdirRoot),
        ],
      },
      bundle: normalizedBundle,
    };
  }

  applyImport({ actorUserId, context, bundle, decisions = {} }) {
    const { analysis, bundle: normalizedBundle } = this.analyzeImport({ bundle, userId: actorUserId });
    const currentSettings = {
      publicUrlPrefix: this.config.publicUrlPrefix || '',
      systemWorkdirRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    };
    const selectedSettings = {
      publicUrlPrefix: pickImportedSettingValue(decisions.settings?.publicUrlPrefix, currentSettings.publicUrlPrefix, normalizedBundle.settings.publicUrlPrefix),
      systemWorkdirRoot: pickImportedSettingValue(decisions.settings?.systemWorkdirRoot, currentSettings.systemWorkdirRoot, normalizedBundle.settings.systemWorkdirRoot),
    };

    if (
      selectedSettings.publicUrlPrefix !== currentSettings.publicUrlPrefix
      || selectedSettings.systemWorkdirRoot !== currentSettings.systemWorkdirRoot
    ) {
      this.updateSystemSettings({
        context,
        publicUrlPrefix: selectedSettings.publicUrlPrefix,
        systemWorkdirRoot: selectedSettings.systemWorkdirRoot,
        userId: actorUserId,
      });
    }

    const roleResults = [];
    for (const role of normalizedBundle.roles) {
      if (role.key === 'admin') {
        roleResults.push({ action: 'ignore', key: role.key, label: role.label });
        continue;
      }
      const existing = this.db.getRoleByKey(role.key);
      if (!existing) {
        this.authService.createRole({
          actorUserId,
          context,
          key: role.key,
          label: role.label,
          permissions: role.permissions,
        });
        roleResults.push({ action: 'create', key: role.key, label: role.label });
        continue;
      }
      if (analyzeRoleConflict(existing, role).identical) {
        roleResults.push({ action: 'ignore', key: role.key, label: role.label });
        continue;
      }
      const decision = String(decisions.roles?.[role.key] || 'skip');
      if (decision !== 'replace') {
        roleResults.push({ action: 'skip', key: role.key, label: role.label });
        continue;
      }
      this.authService.updateRole({
        actorUserId,
        context,
        label: role.label,
        targetRoleKey: role.key,
      });
      this.authService.updateRolePermissions({
        actorUserId,
        context,
        permissions: role.permissions,
        targetRoleKey: role.key,
      });
      roleResults.push({ action: 'replace', key: role.key, label: role.label });
    }

    const sessionResults = [];
    const appliedRoot = selectedSettings.systemWorkdirRoot;
    for (let index = 0; index < normalizedBundle.sessions.length; index += 1) {
      const importedSession = normalizedBundle.sessions[index];
      const importId = `session-${index + 1}`;
      const existing = this.db.getTerminalSessionByOwnerAndName(actorUserId, importedSession.displayName);
      const mappedCwd = projectImportedCwd({
        currentRoot: appliedRoot,
        importedCwd: importedSession.cwd,
        importedRoot: normalizedBundle.settings.systemWorkdirRoot,
      });
      const comparableSession = { ...importedSession, cwd: mappedCwd };
      if (existing && isSessionEquivalent(existing, comparableSession)) {
        sessionResults.push({ action: 'ignore', displayName: importedSession.displayName, importId });
        continue;
      }

      const decision = String(decisions.sessions?.[importId] || (existing ? 'skip' : 'create'));
      if (existing && decision === 'skip') {
        sessionResults.push({ action: 'skip', displayName: importedSession.displayName, importId });
        continue;
      }

      const nextDisplayName = existing && decision === 'copy'
        ? buildNextImportedDisplayName(importedSession.displayName, actorUserId, this.db)
        : importedSession.displayName;
      const proxyPath = resolveImportProxyPath(importedSession.proxyPath, this.db);
      const created = this.sessionManager.createSession({
        context,
        cwd: mappedCwd,
        displayName: nextDisplayName,
        proxyPath,
        proxyPort: proxyPath ? importedSession.proxyPort : null,
        runtimeMode: 'tooling',
        shell: importedSession.shell,
        startupCommand: importedSession.startupCommand,
        userId: actorUserId,
      });
      sessionResults.push({
        action: existing ? 'copy' : 'create',
        adjustedProxyPath: proxyPath !== (importedSession.proxyPath || '') ? proxyPath : '',
        displayName: created.displayName,
        importId,
      });
    }

    this.authService.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'system.config_bundle.imported',
      targetType: 'system',
      targetId: 'config_bundle',
      result: 'success',
      metadata: {
        roles: roleResults.map((role) => `${role.key}:${role.action}`),
        sessions: sessionResults.map((session) => `${session.displayName}:${session.action}`),
        settings: selectedSettings,
      },
    });

    return {
      analysis,
      roles: roleResults,
      sessions: sessionResults,
      settings: selectedSettings,
    };
  }
}

function normalizeBundle(bundle) {
  const raw = (bundle && typeof bundle === 'object') ? bundle : {};
  return {
    schemaVersion: Number(raw.schemaVersion || raw.version || 1),
    sessions: normalizeImportedSessions(raw.sessions),
    settings: {
      publicUrlPrefix: String(raw.settings?.publicUrlPrefix || raw.systemSettings?.publicUrlPrefix || '').trim(),
      systemWorkdirRoot: path.resolve(String(raw.settings?.systemWorkdirRoot || raw.systemSettings?.systemWorkdirRoot || '/')),
    },
    roles: normalizeImportedRoles(raw.roles),
  };
}

function normalizeImportedRoles(input) {
  return (Array.isArray(input) ? input : [])
    .map((role) => ({
      key: normalizeImportRoleKey(role?.key),
      label: String(role?.label || role?.name || '').trim() || normalizeImportRoleKey(role?.key),
      permissions: (role?.permissions && typeof role.permissions === 'object') ? role.permissions : {},
    }))
    .filter((role) => role.key);
}

function normalizeImportedSessions(input) {
  return (Array.isArray(input) ? input : [])
    .map((session) => ({
      cwd: path.resolve(String(session?.cwd || '/')),
      displayName: String(session?.displayName || '').trim(),
      proxyPath: String(session?.proxyPath || '').trim(),
      proxyPort: session?.proxyPort === null || session?.proxyPort === undefined || session?.proxyPort === ''
        ? null
        : Number.parseInt(session.proxyPort, 10),
      runtimeMode: 'tooling',
      shell: String(session?.shell || '/bin/zsh').trim() || '/bin/zsh',
      startupCommand: String(session?.startupCommand || ''),
    }))
    .filter((session) => session.displayName);
}

function normalizeImportRoleKey(key) {
  return String(key || '').trim().toLowerCase();
}

function analyzeRoleConflict(existingRole, importedRole) {
  if (!existingRole) {
    return {
      action: 'create',
      identical: false,
      key: importedRole.key,
      label: importedRole.label,
      requiresChoice: false,
    };
  }

  const identical = existingRole.label === importedRole.label
    && JSON.stringify(parsePermissionsJson(existingRole.permissionsJson, existingRole.key)) === JSON.stringify(importedRole.permissions);
  return {
    action: identical ? 'ignore' : (importedRole.key === 'admin' ? 'ignore' : 'skip'),
    identical,
    key: importedRole.key,
    label: importedRole.label,
    requiresChoice: importedRole.key !== 'admin' && !identical,
  };
}

function buildSettingAnalysis(key, label, currentValue, importedValue) {
  return {
    currentValue,
    different: String(currentValue || '') !== String(importedValue || ''),
    importedValue,
    key,
    label,
    recommended: 'current',
  };
}

function pickImportedSettingValue(decision, currentValue, importedValue) {
  return String(decision || 'current') === 'import' ? importedValue : currentValue;
}

function projectImportedCwd({ importedCwd, importedRoot, currentRoot }) {
  const resolvedImportedRoot = path.resolve(String(importedRoot || currentRoot || '/'));
  const resolvedCurrentRoot = path.resolve(String(currentRoot || importedRoot || '/'));
  const resolvedImportedCwd = path.resolve(String(importedCwd || resolvedImportedRoot));
  const relative = path.relative(resolvedImportedRoot, resolvedImportedCwd);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    return path.resolve(resolvedCurrentRoot, relative);
  }
  return resolvedImportedCwd;
}

function isSessionEquivalent(existingSession, importedSession) {
  return String(existingSession.displayName || '') === String(importedSession.displayName || '')
    && path.resolve(String(existingSession.cwd || '/')) === path.resolve(String(importedSession.cwd || '/'))
    && String(existingSession.shell || '') === String(importedSession.shell || '')
    && String(existingSession.startupCommand || '') === String(importedSession.startupCommand || '')
    && String(existingSession.proxyPath || '') === String(importedSession.proxyPath || '')
    && Number(existingSession.proxyPort || 0) === Number(importedSession.proxyPort || 0);
}

function buildNextImportedDisplayName(baseName, userId, db) {
  const source = String(baseName || 'terminal').trim() || 'terminal';
  let candidate = `${source} (导入)`;
  let index = 2;
  while (db.getTerminalSessionByOwnerAndName(userId, candidate)) {
    candidate = `${source} (导入 ${index})`;
    index += 1;
  }
  return candidate;
}

function resolveImportProxyPath(proxyPath, db) {
  const rawPath = String(proxyPath || '').trim();
  if (!rawPath) {
    return '';
  }
  return db.getTerminalSessionByProxyPath(rawPath) ? '' : rawPath;
}

module.exports = {
  ConfigBundleService,
  isSessionEquivalent,
  normalizeBundle,
  projectImportedCwd,
};
