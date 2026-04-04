const {
  createId,
  createOpaqueToken,
  generateStrongPassword,
  hashPassword,
  hashToken,
  verifyPassword,
} = require('./security');
const {
  defaultPermissionsForRole,
  normalizePermissions,
  parsePermissionsJson,
  parseRoleKeysJson,
  PERMISSION_KEYS,
  pickPrimaryRole,
  sanitizeRoleRecord,
  sanitizeUserRecord,
  stringifyPermissions,
  stringifyRoleKeys,
} = require('./permissions');

class AuthService {
  constructor({ db, config, logger }) {
    this.db = db;
    this.config = config;
    this.logger = logger;
  }

  login({ username, password, context }) {
    const user = this.db.getUserByUsername(username);
    if (!user || !verifyPassword(user.passwordHash, password)) {
      this.writeAuditLog({
        context,
        eventType: 'auth.login.failed',
        targetType: 'user',
        targetId: username,
        result: 'failed',
      });

      const error = new Error('Invalid username or password');
      error.statusCode = 401;
      error.code = 'INVALID_CREDENTIALS';
      throw error;
    }

    const now = new Date();
    const token = createOpaqueToken();
    const session = {
      id: createId(),
      userId: user.id,
      tokenHash: hashToken(token),
      createdAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + this.config.sessionTtlMs).toISOString(),
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    };

    this.db.createAuthSession(session);
    this.writeAuditLog({
      userId: user.id,
      context,
      eventType: 'auth.login.success',
      targetType: 'user',
      targetId: String(user.id),
      result: 'success',
    });

    return {
      sessionToken: token,
      user: sanitizeUserRecord(user),
    };
  }

  logout(sessionToken, context) {
    if (!sessionToken) {
      return;
    }

    this.db.revokeAuthSessionByTokenHash(hashToken(sessionToken), new Date().toISOString());
    this.writeAuditLog({
      context,
      eventType: 'auth.logout',
      targetType: 'session',
      targetId: 'current',
      result: 'success',
    });
  }

  changePassword({ userId, currentPassword, nextPassword, context }) {
    const user = this.db.getUserById(userId);
    if (!user || !verifyPassword(user.passwordHash, currentPassword)) {
      const error = new Error('Current password is incorrect');
      error.statusCode = 401;
      error.code = 'CURRENT_PASSWORD_INVALID';
      throw error;
    }

    validateStrongPassword(nextPassword, 'New password');

    if (currentPassword === nextPassword) {
      const error = new Error('New password must be different from current password');
      error.statusCode = 400;
      error.code = 'PASSWORD_UNCHANGED';
      throw error;
    }

    this.db.updateUserPassword(userId, hashPassword(nextPassword), new Date().toISOString());
    this.writeAuditLog({
      userId,
      context,
      eventType: 'auth.password.changed',
      targetType: 'user',
      targetId: String(userId),
      result: 'success',
    });
  }

  authenticateRequest(sessionToken) {
    if (!sessionToken) {
      return null;
    }

    const record = this.db.getAuthSessionByTokenHash(hashToken(sessionToken));
    if (!record) {
      return null;
    }

    const now = Date.now();
    if (record.revokedAt || now >= Date.parse(record.expiresAt)) {
      return null;
    }

    this.db.touchAuthSession(record.sessionId, new Date().toISOString());
    return {
      session: {
        id: record.sessionId,
        userId: record.userId,
        tokenHash: record.tokenHash,
        createdAt: record.sessionCreatedAt,
        lastSeenAt: record.sessionLastSeenAt,
        expiresAt: record.sessionExpiresAt,
        revokedAt: record.sessionRevokedAt,
        ipAddress: record.sessionIpAddress,
        userAgent: record.sessionUserAgent,
      },
      user: sanitizeUserRecord(record),
    };
  }

  listUsers() {
    return this.db.listUsers().map((user) => sanitizeUserRecord(user));
  }

  listRoles() {
    return this.db.listRoles().map((role) => sanitizeRoleRecord(role));
  }

  createUser({ actorUserId, context, nextPassword, role, roles, username }) {
    const normalizedUsername = String(username || '').trim();
    if (!normalizedUsername) {
      const error = new Error('Username is required');
      error.statusCode = 400;
      error.code = 'USER_USERNAME_REQUIRED';
      throw error;
    }

    const normalizedRoles = this.normalizeRoles(roles !== undefined ? roles : role);
    const primaryRole = pickPrimaryRole(normalizedRoles);
    const generatedPassword = nextPassword ? '' : generateStrongPassword();
    const resolvedPassword = String(nextPassword || generatedPassword);
    validateStrongPassword(resolvedPassword, 'Password');
    const now = new Date().toISOString();
    const permissions = this.buildPermissionsForRoles(normalizedRoles);

    try {
      const created = this.db.createUser({
        passwordHash: hashPassword(resolvedPassword),
        permissionsJson: stringifyPermissions(permissions, primaryRole),
        mustChangePassword: true,
        role: primaryRole,
        roleKeysJson: stringifyRoleKeys(normalizedRoles, primaryRole),
        updatedAt: now,
        username: normalizedUsername,
        createdAt: now,
      });

      this.writeAuditLog({
        userId: actorUserId,
        context,
        eventType: 'auth.user.created',
        targetType: 'user',
        targetId: String(created.id),
        result: 'success',
      });

      return {
        generatedPassword: generatedPassword || null,
        user: sanitizeUserRecord(created),
      };
    } catch (error) {
      throw normalizeUserWriteError(error);
    }
  }

  updateUser({ actorUserId, context, nextPassword, role, roles, targetUserId, username }) {
    const current = this.db.getUserById(targetUserId);
    if (!current) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'USER_NOT_FOUND';
      throw error;
    }
    assertConfigurableUser(current);

    const nextFields = {
      updatedAt: new Date().toISOString(),
    };

    if (username !== undefined) {
      const normalizedUsername = String(username || '').trim();
      if (!normalizedUsername) {
        const error = new Error('Username is required');
        error.statusCode = 400;
        error.code = 'USER_USERNAME_REQUIRED';
        throw error;
      }
      nextFields.username = normalizedUsername;
    }

    if (roles !== undefined || role !== undefined) {
      const nextRoleKeys = this.normalizeRoles(roles !== undefined ? roles : role);
      const nextPrimaryRole = pickPrimaryRole(nextRoleKeys);
      nextFields.role = nextPrimaryRole;
      nextFields.roleKeysJson = stringifyRoleKeys(nextRoleKeys, nextPrimaryRole);
      nextFields.permissionsJson = stringifyPermissions(this.buildPermissionsForRoles(nextRoleKeys), nextPrimaryRole);
    }

    if (nextPassword) {
      validateStrongPassword(nextPassword, 'Password');
      nextFields.passwordHash = hashPassword(nextPassword);
      nextFields.mustChangePassword = true;
    }

    try {
      const updated = this.db.updateUser(targetUserId, nextFields);
      this.writeAuditLog({
        userId: actorUserId,
        context,
        eventType: 'auth.user.updated',
        targetType: 'user',
        targetId: String(updated.id),
        result: 'success',
      });
      return sanitizeUserRecord(updated);
    } catch (error) {
      throw normalizeUserWriteError(error);
    }
  }

  updateUserPermissions({ actorUserId, context, permissions, targetUserId }) {
    const current = this.db.getUserById(targetUserId);
    if (!current) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'USER_NOT_FOUND';
      throw error;
    }
    assertConfigurableUser(current);

    const updated = this.db.updateUser(targetUserId, {
      permissionsJson: stringifyPermissions(permissions, current.role),
      updatedAt: new Date().toISOString(),
    });

    this.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'auth.user.permissions_updated',
      targetType: 'user',
      targetId: String(updated.id),
      result: 'success',
    });

    return sanitizeUserRecord(updated);
  }

  createRole({ actorUserId, context, key, label, permissions }) {
    const normalizedKey = normalizeRoleKey(key);
    if (normalizedKey === 'admin') {
      const error = new Error('管理员角色不可新建');
      error.statusCode = 400;
      error.code = 'ROLE_IMMUTABLE';
      throw error;
    }

    const normalizedLabel = normalizeRoleLabel(label);
    const now = new Date().toISOString();
    try {
      const created = this.db.createRole({
        createdAt: now,
        key: normalizedKey,
        label: normalizedLabel,
        permissionsJson: stringifyPermissions(permissions, normalizedKey),
        systemRole: normalizedKey === 'member',
        updatedAt: now,
      });
      this.writeAuditLog({
        userId: actorUserId,
        context,
        eventType: 'auth.role.created',
        targetType: 'role',
        targetId: normalizedKey,
        result: 'success',
      });
      return sanitizeRoleRecord(created);
    } catch (error) {
      throw normalizeRoleWriteError(error);
    }
  }

  updateRole({ actorUserId, context, label, targetRoleKey }) {
    const current = this.requireRoleRecord(targetRoleKey);
    assertConfigurableRole(current, { allowMember: true });

    try {
      const updated = this.db.updateRole(current.key, {
        label: label === undefined ? current.label : normalizeRoleLabel(label),
        updatedAt: new Date().toISOString(),
      });
      this.writeAuditLog({
        userId: actorUserId,
        context,
        eventType: 'auth.role.updated',
        targetType: 'role',
        targetId: current.key,
        result: 'success',
      });
      return sanitizeRoleRecord(updated);
    } catch (error) {
      throw normalizeRoleWriteError(error);
    }
  }

  updateRoleMembers({ actorUserId, context, memberReassignments, memberUserIds, targetRoleKey }) {
    const current = this.requireRoleRecord(targetRoleKey);
    assertConfigurableRole(current, { allowMember: true });

    const allUsers = this.db.listUsers().filter((user) => !parseRoleKeysJson(user.roleKeysJson, user.role).includes('admin'));
    const allUserIds = new Set(allUsers.map((user) => String(user.id)));
    const uniqueMemberIds = [...new Set((Array.isArray(memberUserIds) ? memberUserIds : [])
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isInteger(value) && value > 0)
      .map(String))];

    for (const userId of uniqueMemberIds) {
      if (!allUserIds.has(userId)) {
        const error = new Error('角色成员包含无效用户');
        error.statusCode = 400;
        error.code = 'ROLE_MEMBER_INVALID';
        throw error;
      }
    }

    const updatedAt = new Date().toISOString();
    const selectedMemberIds = new Set(uniqueMemberIds);

    for (const user of allUsers) {
      const userId = String(user.id);
      const currentRoleKeys = parseRoleKeysJson(user.roleKeysJson, user.role);
      const isCurrentRoleMember = currentRoleKeys.includes(current.key);
      const shouldJoinRole = selectedMemberIds.has(userId);
      if (shouldJoinRole === isCurrentRoleMember) {
        continue;
      }

      const nextRoleKeys = shouldJoinRole
        ? [...currentRoleKeys, current.key]
        : currentRoleKeys.filter((roleKey) => roleKey !== current.key);

      if (nextRoleKeys.length === 0) {
        const error = new Error(`用户 ${user.username} 至少保留一个角色`);
        error.statusCode = 400;
        error.code = 'USER_ROLE_REQUIRED';
        throw error;
      }

      const nextPrimaryRole = pickPrimaryRole(nextRoleKeys);
      this.db.updateUser(user.id, {
        permissionsJson: stringifyPermissions(this.buildPermissionsForRoles(nextRoleKeys), nextPrimaryRole),
        role: nextPrimaryRole,
        roleKeysJson: stringifyRoleKeys(nextRoleKeys, nextPrimaryRole),
        updatedAt,
      });
    }

    const updatedRole = this.db.getRoleByKey(current.key);
    this.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'auth.role.members_updated',
      targetType: 'role',
      targetId: current.key,
      result: 'success',
      metadata: {
        memberUserIds: uniqueMemberIds,
        ignoredMemberReassignments: Boolean(memberReassignments),
      },
    });

    return sanitizeRoleRecord(updatedRole);
  }

  updateRolePermissions({ actorUserId, context, permissions, targetRoleKey }) {
    const current = this.requireRoleRecord(targetRoleKey);
    assertConfigurableRole(current, { allowMember: true });
    const updatedAt = new Date().toISOString();
    const permissionsJson = stringifyPermissions(permissions, current.key);

    try {
      const updated = this.db.updateRole(current.key, {
        permissionsJson,
        updatedAt,
      });
      this.db.updateUsersPermissionsByRole(current.key, permissionsJson, updatedAt);
      this.writeAuditLog({
        userId: actorUserId,
        context,
        eventType: 'auth.role.permissions_updated',
        targetType: 'role',
        targetId: current.key,
        result: 'success',
      });
      return sanitizeRoleRecord(updated);
    } catch (error) {
      throw normalizeRoleWriteError(error);
    }
  }

  deleteRole({ actorUserId, context, targetRoleKey }) {
    const current = this.requireRoleRecord(targetRoleKey);
    assertConfigurableRole(current);
    if (this.db.countUsersByRole(current.key) > 0) {
      const error = new Error('仍有用户绑定该角色');
      error.statusCode = 400;
      error.code = 'ROLE_DELETE_HAS_USERS';
      throw error;
    }

    this.db.deleteRole(current.key);
    this.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'auth.role.deleted',
      targetType: 'role',
      targetId: current.key,
      result: 'success',
    });
    return { ok: true };
  }

  deleteUser({ actorUserId, context, targetUserId }) {
    const current = this.db.getUserById(targetUserId);
    if (!current) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'USER_NOT_FOUND';
      throw error;
    }
    assertConfigurableUser(current);

    if (this.db.countTerminalSessionsOwnedByUser(targetUserId) > 0) {
      const error = new Error('User still owns terminal sessions');
      error.statusCode = 400;
      error.code = 'USER_DELETE_HAS_TERMINALS';
      throw error;
    }

    this.db.deleteUser(targetUserId);
    this.writeAuditLog({
      userId: actorUserId,
      context,
      eventType: 'auth.user.deleted',
      targetType: 'user',
      targetId: String(targetUserId),
      result: 'success',
    });

    return { ok: true };
  }

  updateOwnProfile({ userId, context, username, currentPassword, nextPassword }) {
    const current = this.db.getUserById(userId);
    if (!current) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'USER_NOT_FOUND';
      throw error;
    }

    const nextFields = {
      updatedAt: new Date().toISOString(),
    };

    if (username !== undefined) {
      const normalizedUsername = String(username || '').trim();
      if (!normalizedUsername) {
        const error = new Error('Username is required');
        error.statusCode = 400;
        error.code = 'USER_USERNAME_REQUIRED';
        throw error;
      }
      nextFields.username = normalizedUsername;
    }

    const wantsPasswordChange = Boolean(current.mustChangePassword) || currentPassword || nextPassword;
    if (wantsPasswordChange) {
      if (!verifyPassword(current.passwordHash, currentPassword || '')) {
        const error = new Error('Current password is incorrect');
        error.statusCode = 401;
        error.code = 'CURRENT_PASSWORD_INVALID';
        throw error;
      }
      validateStrongPassword(nextPassword, 'New password');
      if (currentPassword === nextPassword) {
        const error = new Error('New password must be different from current password');
        error.statusCode = 400;
        error.code = 'PASSWORD_UNCHANGED';
        throw error;
      }
      nextFields.passwordHash = hashPassword(nextPassword);
      nextFields.mustChangePassword = false;
    }

    try {
      const updated = this.db.updateUser(userId, nextFields);
      this.writeAuditLog({
        userId,
        context,
        eventType: 'auth.profile.updated',
        targetType: 'user',
        targetId: String(userId),
        result: 'success',
      });
      return sanitizeUserRecord(updated);
    } catch (error) {
      throw normalizeUserWriteError(error);
    }
  }

  listAuditLogs({ limit = 200 } = {}) {
    return this.db.listAuditLogs(limit).map((record) => ({
      createdAt: record.createdAt,
      eventType: record.eventType,
      id: record.id,
      ipAddress: record.ipAddress,
      metadata: parseMetadataJson(record.metadataJson),
      result: record.result,
      targetId: record.targetId,
      targetType: record.targetType,
      userAgent: record.userAgent,
      userId: record.userId,
      username: record.username || '',
    }));
  }

  createAttachToken({ userId, terminalSessionId, context }) {
    const token = createOpaqueToken();
    const now = new Date();
    this.db.createAttachToken({
      id: createId(),
      terminalSessionId,
      userId,
      tokenHash: hashToken(token),
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + this.config.attachTokenTtlMs).toISOString(),
    });

    this.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.attach_token_issued',
      targetType: 'terminal_session',
      targetId: terminalSessionId,
      result: 'success',
    });

    return token;
  }

  consumeAttachToken({ userId, terminalSessionId, attachToken, context }) {
    const record = this.db.getAttachTokenByHash(hashToken(attachToken));
    if (!record) {
      return false;
    }

    const expired = Date.now() >= Date.parse(record.expiresAt);
    if (
      record.usedAt ||
      expired ||
      record.userId !== userId ||
      record.terminalSessionId !== terminalSessionId
    ) {
      return false;
    }

    this.db.markAttachTokenUsed(record.id, new Date().toISOString());
    this.writeAuditLog({
      userId,
      context,
      eventType: 'terminal.session.attached',
      targetType: 'terminal_session',
      targetId: terminalSessionId,
      result: 'success',
    });
    return true;
  }

  writeAuditLog({ userId = null, context, eventType, targetType, targetId, result, metadata = {} }) {
    this.db.insertAuditLog({
      id: createId(),
      userId,
      eventType,
      targetType,
      targetId,
      result,
      ipAddress: context?.ipAddress || '',
      userAgent: context?.userAgent || '',
      metadataJson: JSON.stringify(metadata),
      createdAt: new Date().toISOString(),
    });
  }

  requireRoleRecord(roleKey) {
    const normalizedRole = normalizeRoleKey(roleKey);
    const roleRecord = this.db.getRoleByKey(normalizedRole);
    if (!roleRecord) {
      const error = new Error('Unsupported user role');
      error.statusCode = 400;
      error.code = 'USER_ROLE_INVALID';
      throw error;
    }
    return roleRecord;
  }

  normalizeRole(role) {
    return this.requireRoleRecord(role).key;
  }

  normalizeRoles(roles) {
    const values = Array.isArray(roles) ? roles : roles === undefined ? ['member'] : [roles];
    const normalized = [];
    const seen = new Set();
    for (const value of values) {
      const roleRecord = this.requireRoleRecord(value);
      if (seen.has(roleRecord.key)) {
        continue;
      }
      seen.add(roleRecord.key);
      normalized.push(roleRecord.key);
    }
    if (normalized.length === 0) {
      const error = new Error('至少选择一个角色');
      error.statusCode = 400;
      error.code = 'USER_ROLE_REQUIRED';
      throw error;
    }
    return normalized;
  }

  buildPermissionsForRoles(roleKeys) {
    if (roleKeys.includes('admin')) {
      return defaultPermissionsForRole('admin');
    }
    const permissions = Object.fromEntries(PERMISSION_KEYS.map((permissionKey) => [permissionKey, false]));
    for (const roleKey of roleKeys) {
      const roleRecord = this.requireRoleRecord(roleKey);
      const rolePermissions = parsePermissionsJson(roleRecord.permissionsJson, roleKey);
      for (const [permissionKey, enabled] of Object.entries(rolePermissions)) {
        permissions[permissionKey] = Boolean(permissions[permissionKey] || enabled);
      }
    }
    return permissions;
  }
}

function normalizeRoleKey(role) {
  const normalizedRole = String(role || 'member').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(normalizedRole)) {
    const error = new Error('Unsupported user role');
    error.statusCode = 400;
    error.code = 'USER_ROLE_INVALID';
    throw error;
  }
  return normalizedRole;
}

function normalizeRoleLabel(label) {
  const normalizedLabel = String(label || '').trim();
  if (!normalizedLabel) {
    const error = new Error('Role label is required');
    error.statusCode = 400;
    error.code = 'ROLE_LABEL_REQUIRED';
    throw error;
  }
  return normalizedLabel;
}

function assertConfigurableUser(user) {
  if (user.role !== 'admin') {
    return;
  }

  const error = new Error('Admin user cannot be changed in user management');
  error.statusCode = 400;
  error.code = 'ADMIN_IMMUTABLE';
  throw error;
}

function assertConfigurableRole(role, { allowMember = false } = {}) {
  if (!role) {
    return;
  }
  if (role.key === 'admin') {
    const error = new Error('管理员角色不可修改');
    error.statusCode = 400;
    error.code = 'ROLE_IMMUTABLE';
    throw error;
  }
  if (!allowMember && role.key === 'member') {
    const error = new Error('成员角色不可删除');
    error.statusCode = 400;
    error.code = 'ROLE_IMMUTABLE';
    throw error;
  }
}

function validateStrongPassword(password, label = 'Password') {
  const value = String(password || '');
  if (value.length < 8) {
    const error = new Error(`${label} must be at least 8 characters`);
    error.statusCode = 400;
    error.code = 'PASSWORD_TOO_SHORT';
    throw error;
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
    const error = new Error(`${label} must include letters, numbers, and special characters`);
    error.statusCode = 400;
    error.code = 'PASSWORD_TOO_WEAK';
    throw error;
  }
}

function normalizeUserWriteError(error) {
  if (String(error?.message || '').includes('UNIQUE constraint failed: users.username')) {
    const conflict = new Error('Username already exists');
    conflict.statusCode = 409;
    conflict.code = 'USER_USERNAME_CONFLICT';
    return conflict;
  }

  return error;
}

function normalizeRoleWriteError(error) {
  const message = String(error?.message || '');
  if (message.includes('UNIQUE constraint failed: roles.key')) {
    const conflict = new Error('角色标识已存在');
    conflict.statusCode = 409;
    conflict.code = 'ROLE_KEY_CONFLICT';
    return conflict;
  }
  if (message.includes('idx_roles_label_nocase') || message.includes('UNIQUE constraint failed: roles.label')) {
    const conflict = new Error('角色名称已存在');
    conflict.statusCode = 409;
    conflict.code = 'ROLE_LABEL_CONFLICT';
    return conflict;
  }
  return error;
}

function parseMetadataJson(rawValue) {
  if (!rawValue) {
    return {};
  }
  try {
    return JSON.parse(rawValue);
  } catch (error) {
    return {};
  }
}

module.exports = {
  AuthService,
  validateStrongPassword,
};
