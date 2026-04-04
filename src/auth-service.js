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

    if (String(nextPassword || '').length < 8) {
      const error = new Error('New password must be at least 8 characters');
      error.statusCode = 400;
      error.code = 'PASSWORD_TOO_SHORT';
      throw error;
    }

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
        createdAt: record.createdAt,
        lastSeenAt: record.lastSeenAt,
        expiresAt: record.expiresAt,
        revokedAt: record.revokedAt,
        ipAddress: record.ipAddress,
        userAgent: record.userAgent,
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

    if (String(nextPassword || '').length < 8) {
      const error = new Error('Password must be at least 8 characters');
      error.statusCode = 400;
      error.code = 'PASSWORD_TOO_SHORT';
      throw error;
    }

    const normalizedRole = normalizeRole(role);
    const now = new Date().toISOString();

    try {
      const created = this.db.createUser({
        passwordHash: hashPassword(nextPassword),
        permissionsJson: stringifyPermissions(defaultPermissionsForRole(normalizedRole), normalizedRole),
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
      if (String(nextPassword).length < 8) {
        const error = new Error('Password must be at least 8 characters');
        error.statusCode = 400;
        error.code = 'PASSWORD_TOO_SHORT';
        throw error;
      }
      nextFields.passwordHash = hashPassword(nextPassword);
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

function normalizeUserWriteError(error) {
  if (String(error?.message || '').includes('UNIQUE constraint failed: users.username')) {
    const conflict = new Error('Username already exists');
    conflict.statusCode = 409;
    conflict.code = 'USER_USERNAME_CONFLICT';
    return conflict;
  }

  return error;
}

module.exports = {
  AuthService,
};
