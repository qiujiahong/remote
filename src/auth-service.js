const { createId, createOpaqueToken, hashPassword, hashToken, verifyPassword } = require('./security');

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
      user: sanitizeUser(user),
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
      user: sanitizeUser(record),
    };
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

function sanitizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
  };
}

module.exports = {
  AuthService,
};
