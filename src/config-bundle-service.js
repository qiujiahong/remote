const path = require('node:path');
const { normalizeExternalServiceUrl } = require('./external-service-url');
const { parsePermissionsJson } = require('./permissions');
const { normalizeServiceProxyPath, normalizeServiceProxyTargetUrl } = require('./service-proxy-config');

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
        externalServiceUrl: session.externalServiceUrl || '',
        runtimeMode: 'tooling',
        shell: session.shell,
        serviceProxies: listSessionServiceProxies(this.db, session.id),
        startupCommand: session.startupCommand || '',
      });
    }

    return {
      app: 'Remote Dev Assistant',
      exportedAt: new Date().toISOString(),
      schemaVersion: 2,
      sessions: selectedSessions,
      settings: {
        publicUrlPrefix: this.config.publicUrlPrefix || '',
        serviceProxies: this.db.listSystemServiceProxies().map((proxy) => ({
          proxyPath: proxy.proxyPath,
          targetUrl: proxy.targetUrl,
        })),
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
      serviceProxies: this.db.listSystemServiceProxies().map((proxy) => ({
        proxyPath: proxy.proxyPath,
        targetUrl: proxy.targetUrl,
      })),
      systemWorkdirRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    };
    const roles = normalizedBundle.roles.map((role) => analyzeRoleConflict(this.db.getRoleByKey(role.key), role));
    const sessions = normalizedBundle.sessions.map((session, index) => {
      const importId = `session-${index + 1}`;
      const existingByName = this.db.getTerminalSessionByOwnerAndName(userId, session.displayName);
      const projectedCwd = projectImportedCwd({
        currentRoot: currentSettings.systemWorkdirRoot,
        importedCwd: session.cwd,
        importedRoot: normalizedBundle.settings.systemWorkdirRoot,
      });
      const identical = existingByName
        ? isSessionEquivalent(existingByName, { ...session, cwd: projectedCwd })
        : false;

      return {
        action: identical ? 'ignore' : existingByName ? 'skip' : 'create',
        displayName: session.displayName,
        existingDisplayName: existingByName?.displayName || '',
        identical,
        importId,
        projectedCwd,
        requiresChoice: !identical && Boolean(existingByName),
      };
    });

    return {
      analysis: {
        roles,
        sessions,
        settings: [
          buildSettingAnalysis('publicUrlPrefix', '系统对外服务 URL 前缀地址', currentSettings.publicUrlPrefix, normalizedBundle.settings.publicUrlPrefix),
          buildSettingAnalysis('serviceProxies', '系统代理配置', currentSettings.serviceProxies, normalizedBundle.settings.serviceProxies),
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
      serviceProxies: this.db.listSystemServiceProxies().map((proxy) => ({
        proxyPath: proxy.proxyPath,
        targetUrl: proxy.targetUrl,
      })),
      systemWorkdirRoot: this.config.systemWorkdirRoot || this.config.defaultWorkdir,
    };
    const selectedSettings = {
      publicUrlPrefix: pickImportedSettingValue(decisions.settings?.publicUrlPrefix, currentSettings.publicUrlPrefix, normalizedBundle.settings.publicUrlPrefix),
      serviceProxies: pickImportedSettingValue(decisions.settings?.serviceProxies, currentSettings.serviceProxies, normalizedBundle.settings.serviceProxies),
      systemWorkdirRoot: pickImportedSettingValue(decisions.settings?.systemWorkdirRoot, currentSettings.systemWorkdirRoot, normalizedBundle.settings.systemWorkdirRoot),
    };

    if (
      selectedSettings.publicUrlPrefix !== currentSettings.publicUrlPrefix
      || serializeComparableValue(selectedSettings.serviceProxies) !== serializeComparableValue(currentSettings.serviceProxies)
      || selectedSettings.systemWorkdirRoot !== currentSettings.systemWorkdirRoot
    ) {
      this.updateSystemSettings({
        context,
        publicUrlPrefix: selectedSettings.publicUrlPrefix,
        serviceProxies: selectedSettings.serviceProxies,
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
      const created = this.sessionManager.createSession({
        context,
        cwd: mappedCwd,
        displayName: nextDisplayName,
        externalServiceUrl: importedSession.externalServiceUrl,
        runtimeMode: 'tooling',
        shell: importedSession.shell,
        serviceProxies: importedSession.serviceProxies,
        startupCommand: importedSession.startupCommand,
        userId: actorUserId,
      });
      sessionResults.push({
        action: existing ? 'copy' : 'create',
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
  const normalizedSessions = normalizeImportedSessions(raw.sessions);
  const explicitSystemServiceProxies = normalizeImportedSystemServiceProxies(
    raw.settings?.serviceProxies
      || raw.settings?.systemServiceProxies
      || raw.systemSettings?.serviceProxies
      || raw.systemSettings?.systemServiceProxies,
  );
  return {
    schemaVersion: Number(raw.schemaVersion || raw.version || 2),
    sessions: normalizedSessions,
    settings: {
      publicUrlPrefix: String(raw.settings?.publicUrlPrefix || raw.systemSettings?.publicUrlPrefix || '').trim(),
      serviceProxies: explicitSystemServiceProxies.length > 0
        ? explicitSystemServiceProxies
        : collectLegacySessionServiceProxies(normalizedSessions),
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
    .map((session) => {
      const serviceProxies = normalizeImportedServiceProxies(session);
      return {
        cwd: path.resolve(String(session?.cwd || '/')),
        displayName: String(session?.displayName || '').trim(),
        externalServiceUrl: normalizeImportedExternalServiceUrl(session?.externalServiceUrl),
        proxyPath: serviceProxies[0]?.proxyPath || '',
        targetUrl: serviceProxies[0]?.targetUrl || '',
        runtimeMode: 'tooling',
        shell: String(session?.shell || '/bin/zsh').trim() || '/bin/zsh',
        serviceProxies,
        startupCommand: String(session?.startupCommand || ''),
      };
    })
    .filter((session) => session.displayName);
}

function normalizeImportedServiceProxies(session) {
  const rawList = Array.isArray(session?.serviceProxies) && session.serviceProxies.length > 0
    ? session.serviceProxies
    : ((session?.proxyPath || session?.targetUrl || session?.proxyPort)
      ? [{ proxyPath: session.proxyPath, targetUrl: session.targetUrl, proxyPort: session.proxyPort }]
      : []);
  const seenPaths = new Set();
  const normalized = [];
  for (const proxy of rawList) {
    const proxyPath = normalizeImportedProxyPath(proxy?.proxyPath);
    const targetUrl = normalizeImportedTargetUrl(proxy?.targetUrl)
      || buildLegacyImportedTargetUrl(proxyPath, proxy?.proxyPort);
    if (!proxyPath && !targetUrl) {
      continue;
    }
    if (!proxyPath || !targetUrl) {
      continue;
    }
    const key = proxyPath.toLowerCase();
    if (seenPaths.has(key)) {
      continue;
    }
    seenPaths.add(key);
    normalized.push({ proxyPath, targetUrl });
  }
  return normalized;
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
    currentDisplayValue: formatSettingDisplayValue(currentValue),
    different: serializeComparableValue(currentValue) !== serializeComparableValue(importedValue),
    importedValue,
    importedDisplayValue: formatSettingDisplayValue(importedValue),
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
    && String(existingSession.externalServiceUrl || '') === String(importedSession.externalServiceUrl || '')
    && String(existingSession.shell || '') === String(importedSession.shell || '')
    && serializeComparableValue(normalizeComparableServiceProxies(existingSession.serviceProxies, existingSession))
      === serializeComparableValue(normalizeComparableServiceProxies(importedSession.serviceProxies, importedSession))
    && String(existingSession.startupCommand || '') === String(importedSession.startupCommand || '');
}

function serializeComparableValue(value) {
  if (Array.isArray(value) || (value && typeof value === 'object')) {
    return JSON.stringify(value);
  }
  return String(value || '');
}

function formatSettingDisplayValue(value) {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '空';
    }
    return value
      .map((item) => `${item.proxyPath || '—'} -> ${item.targetUrl || '—'}`)
      .join('，');
  }
  return String(value || '空');
}

function normalizeImportedSystemServiceProxies(input) {
  const seenPaths = new Set();
  const normalized = [];
  for (const proxy of Array.isArray(input) ? input : []) {
    const proxyPath = normalizeImportedProxyPath(proxy?.proxyPath);
    const targetUrl = normalizeImportedTargetUrl(proxy?.targetUrl);
    if (!proxyPath || !targetUrl) {
      continue;
    }
    const key = proxyPath.toLowerCase();
    if (seenPaths.has(key)) {
      continue;
    }
    seenPaths.add(key);
    normalized.push({ proxyPath, targetUrl });
  }
  return normalized;
}

function collectLegacySessionServiceProxies(sessions) {
  const seenPaths = new Set();
  const normalized = [];
  for (const session of Array.isArray(sessions) ? sessions : []) {
    for (const proxy of Array.isArray(session?.serviceProxies) ? session.serviceProxies : []) {
      const proxyPath = normalizeImportedProxyPath(proxy?.proxyPath);
      const targetUrl = normalizeImportedTargetUrl(proxy?.targetUrl)
        || buildLegacyImportedTargetUrl(proxyPath, proxy?.proxyPort);
      if (!proxyPath || !targetUrl) {
        continue;
      }
      const key = proxyPath.toLowerCase();
      if (seenPaths.has(key)) {
        continue;
      }
      seenPaths.add(key);
      normalized.push({
        proxyPath,
        targetUrl,
      });
    }
  }
  return normalized;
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

function resolveImportServiceProxies(serviceProxies, db) {
  const nextServiceProxies = [];
  const droppedProxyPaths = [];
  const seenPaths = new Set();
  for (const proxy of Array.isArray(serviceProxies) ? serviceProxies : []) {
    const proxyPath = normalizeImportedProxyPath(proxy?.proxyPath);
    const targetUrl = normalizeImportedTargetUrl(proxy?.targetUrl)
      || buildLegacyImportedTargetUrl(proxyPath, proxy?.proxyPort);
    if (!proxyPath || !targetUrl) {
      continue;
    }
    const key = proxyPath.toLowerCase();
    if (seenPaths.has(key) || db.getManagedServiceProxyByPath(proxyPath)) {
      droppedProxyPaths.push(proxyPath);
      continue;
    }
    seenPaths.add(key);
    nextServiceProxies.push({ proxyPath, targetUrl });
  }
  return {
    droppedProxyPaths,
    serviceProxies: nextServiceProxies,
  };
}

function listSessionServiceProxies(db, sessionId) {
  return db.listTerminalServiceProxiesForSession(sessionId)
    .map((proxy) => ({
      proxyPath: proxy.proxyPath,
      targetUrl: proxy.targetUrl,
    }));
}

function hydrateSessionWithServiceProxies(session, db) {
  if (!session) {
    return null;
  }
  const serviceProxies = listSessionServiceProxies(db, session.id);
  return {
    ...session,
    proxyPath: session.proxyPath || serviceProxies[0]?.proxyPath || '',
    targetUrl: session.targetUrl || serviceProxies[0]?.targetUrl || '',
    serviceProxies,
  };
}

function findImportProxyConflicts(serviceProxies, db, excludeSessionId = null) {
  const conflicts = [];
  const seenPaths = new Set();
  for (const proxy of Array.isArray(serviceProxies) ? serviceProxies : []) {
    const proxyPath = normalizeImportedProxyPath(proxy?.proxyPath);
    if (!proxyPath || seenPaths.has(proxyPath.toLowerCase())) {
      continue;
    }
    seenPaths.add(proxyPath.toLowerCase());
    const existing = db.getManagedServiceProxyByPath(proxyPath);
    if (!existing) {
      continue;
    }
    if (String(existing.ownerSessionId || existing.terminalSessionId || existing.sessionId || '') === String(excludeSessionId || '')) {
      continue;
    }
    conflicts.push({
      proxyPath,
      targetUrl: existing.targetUrl,
      terminalSessionId: existing.ownerSessionId || existing.terminalSessionId || existing.sessionId,
    });
  }
  return conflicts;
}

function normalizeComparableServiceProxies(serviceProxies, legacySession = {}) {
  if (Array.isArray(serviceProxies) && serviceProxies.length > 0) {
    return serviceProxies.map((proxy) => ({
      proxyPath: normalizeImportedProxyPath(proxy?.proxyPath),
      targetUrl: normalizeImportedTargetUrl(proxy?.targetUrl)
        || buildLegacyImportedTargetUrl(proxy?.proxyPath, proxy?.proxyPort),
    }));
  }
  if (legacySession.proxyPath || legacySession.targetUrl || legacySession.proxyPort) {
    return [{
      proxyPath: normalizeImportedProxyPath(legacySession.proxyPath),
      targetUrl: normalizeImportedTargetUrl(legacySession.targetUrl)
        || buildLegacyImportedTargetUrl(legacySession.proxyPath, legacySession.proxyPort),
    }];
  }
  return [];
}

function normalizeImportedProxyPath(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  try {
    return normalizeServiceProxyPath(raw);
  } catch (error) {
    return '';
  }
}

function normalizeImportedProxyPort(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number.parseInt(String(value), 10);
  return Number.isInteger(parsed) ? parsed : null;
}

function buildLegacyImportedTargetUrl(proxyPath, proxyPort) {
  const normalizedProxyPath = normalizeImportedProxyPath(proxyPath);
  const normalizedProxyPort = normalizeImportedProxyPort(proxyPort);
  if (!normalizedProxyPath || normalizedProxyPort === null) {
    return '';
  }
  return `http://127.0.0.1:${normalizedProxyPort}${normalizedProxyPath}`;
}

function normalizeImportedTargetUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  try {
    return normalizeServiceProxyTargetUrl(raw);
  } catch (error) {
    return '';
  }
}

function normalizeImportedExternalServiceUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  try {
    return normalizeExternalServiceUrl(raw);
  } catch (error) {
    return '';
  }
}

module.exports = {
  ConfigBundleService,
  isSessionEquivalent,
  normalizeBundle,
  projectImportedCwd,
};
