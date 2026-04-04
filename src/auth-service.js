const { createId, createOpaqueToken, hashPassword, hashToken, verifyPassword } = require('./security');
const {
  defaultPermissionsForRole,
  normalizePermissions,
  parsePermissionsJson,
  sanitizeUserRecord,
  stringifyPermissions,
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

  createUser({ actorUserId, context, nextPassword, role, username }) {
    const normalizedUsername = String(username || '').trim();
    if (!normalizedUsername) {
      const error = new Error('Username is required');
      error.statusCode = 400;
      error.code = 'USER_USERNAME_REQUIRED';
      throw error;
    }

    validateStrongPassword(nextPassword, 'Password');

    const normalizedRole = normalizeRole(role);
    const now = new Date().toISOString();

    try {
      const created = this.db.createUser({
        passwordHash: hashPassword(nextPassword),
        permissionsJson: stringifyPermissions(defaultPermissionsForRole(normalizedRole), normalizedRole),
        mustChangePassword: true,
        role: normalizedRole,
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

      return sanitizeUserRecord(created);
    } catch (error) {
      throw normalizeUserWriteError(error);
    }
  }

  updateUser({ actorUserId, context, nextPassword, role, targetUserId, username }) {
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

    if (role !== undefined) {
      nextFields.role = normalizeRole(role);
      nextFields.permissionsJson = stringifyPermissions(
        normalizePermissions(parsePermissionsJson(current.permissionsJson, nextFields.role), nextFields.role),
        nextFields.role,
      );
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
}

function normalizeRole(role) {
  const normalizedRole = String(role || 'member').trim().toLowerCase();
  if (!['admin', 'member'].includes(normalizedRole)) {
    const error = new Error('Unsupported user role');
    error.statusCode = 400;
    error.code = 'USER_ROLE_INVALID';
    throw error;
  }
  return normalizedRole;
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
};
