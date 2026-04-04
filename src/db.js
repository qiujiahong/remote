const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword } = require('./security');
const { stringifyPermissions } = require('./permissions');

class AppDatabase {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.db = null;
  }

  initialize() {
    fs.mkdirSync(path.dirname(this.config.databasePath), { recursive: true });
    this.db = new DatabaseSync(this.config.databasePath);
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'admin',
        permissions_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        ip_address TEXT,
        user_agent TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS terminal_sessions (
        id TEXT PRIMARY KEY,
        owner_user_id INTEGER NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        cwd TEXT NOT NULL,
        shell TEXT NOT NULL,
        startup_command TEXT NOT NULL DEFAULT '',
        platform TEXT NOT NULL,
        tmux_session_name TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_attached_at TEXT,
        closed_at TEXT,
        exit_reason TEXT,
        active_connection_count INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (owner_user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS attach_tokens (
        id TEXT PRIMARY KEY,
        terminal_session_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        FOREIGN KEY (terminal_session_id) REFERENCES terminal_sessions(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS terminal_access_grants (
        terminal_session_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        permissions_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (terminal_session_id, user_id),
        FOREIGN KEY (terminal_session_id) REFERENCES terminal_sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        event_type TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        result TEXT NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
    `);

    this.ensureUserColumns();
    this.ensureTerminalSessionColumns();

    this.ensureAdminUser();
  }

  ensureTerminalSessionColumns() {
    const columns = this.db.prepare(`PRAGMA table_info(terminal_sessions)`).all();
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('startup_command')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN startup_command TEXT NOT NULL DEFAULT ''
      `);
    }
  }

  ensureUserColumns() {
    const columns = this.db.prepare(`PRAGMA table_info(users)`).all();
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('permissions_json')) {
      this.db.exec(`
        ALTER TABLE users
        ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{}'
      `);
    }
  }

  ensureAdminUser() {
    const existing = this.getUserByUsername(this.config.adminUsername);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(this.config.adminPassword);
    this.db.prepare(`
      INSERT INTO users (username, password_hash, role, permissions_json, created_at, updated_at)
      VALUES (?, ?, 'admin', ?, ?, ?)
    `).run(
      this.config.adminUsername,
      passwordHash,
      stringifyPermissions({}, 'admin'),
      now,
      now,
    );

    this.logger.warn('Created bootstrap admin user', {
      username: this.config.adminUsername,
      note: 'Set RDA_ADMIN_USERNAME and RDA_ADMIN_PASSWORD in real deployments.',
    });

    return this.getUserByUsername(this.config.adminUsername);
  }

  getUserByUsername(username) {
    return this.db.prepare(`
      SELECT
        id,
        username,
        password_hash AS passwordHash,
        role,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM users
      WHERE username = ?
    `).get(username);
  }

  getUserById(id) {
    return this.db.prepare(`
      SELECT
        id,
        username,
        password_hash AS passwordHash,
        role,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM users
      WHERE id = ?
    `).get(id);
  }

  listUsers() {
    return this.db.prepare(`
      SELECT
        id,
        username,
        password_hash AS passwordHash,
        role,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM users
      ORDER BY id ASC
    `).all();
  }

  updateUserPassword(id, passwordHash, updatedAt) {
    this.db.prepare(`
      UPDATE users
      SET password_hash = ?, updated_at = ?
      WHERE id = ?
    `).run(passwordHash, updatedAt, id);
  }

  createUser(user) {
    const result = this.db.prepare(`
      INSERT INTO users (username, password_hash, role, permissions_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      user.username,
      user.passwordHash,
      user.role,
      user.permissionsJson,
      user.createdAt,
      user.updatedAt,
    );

    return this.getUserById(result.lastInsertRowid);
  }

  updateUser(id, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return this.getUserById(id);
    }

    const assignments = keys.map((key) => `${camelToSnake(key)} = ?`).join(', ');
    const values = keys.map((key) => fields[key]);
    values.push(id);

    this.db.prepare(`
      UPDATE users
      SET ${assignments}
      WHERE id = ?
    `).run(...values);

    return this.getUserById(id);
  }

  createAuthSession(session) {
    this.db.prepare(`
      INSERT INTO auth_sessions (
        id, user_id, token_hash, created_at, last_seen_at, expires_at, revoked_at, ip_address, user_agent
      )
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(
      session.id,
      session.userId,
      session.tokenHash,
      session.createdAt,
      session.lastSeenAt,
      session.expiresAt,
      session.ipAddress,
      session.userAgent,
    );
  }

  getAuthSessionByTokenHash(tokenHash) {
    return this.db.prepare(`
      SELECT
        s.id AS sessionId,
        s.user_id AS userId,
        s.token_hash AS tokenHash,
        s.created_at AS createdAt,
        s.last_seen_at AS lastSeenAt,
        s.expires_at AS expiresAt,
        s.revoked_at AS revokedAt,
        s.ip_address AS ipAddress,
        s.user_agent AS userAgent,
        u.id AS id,
        u.username AS username,
        u.password_hash AS passwordHash,
        u.role AS role,
        u.permissions_json AS permissionsJson
      FROM auth_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
  }

  touchAuthSession(id, timestamp) {
    this.db.prepare(`
      UPDATE auth_sessions
      SET last_seen_at = ?
      WHERE id = ?
    `).run(timestamp, id);
  }

  revokeAuthSessionByTokenHash(tokenHash, revokedAt) {
    this.db.prepare(`
      UPDATE auth_sessions
      SET revoked_at = ?
      WHERE token_hash = ?
    `).run(revokedAt, tokenHash);
  }

  createTerminalSession(session) {
    this.db.prepare(`
      INSERT INTO terminal_sessions (
        id, owner_user_id, display_name, status, cwd, shell, startup_command, platform, tmux_session_name, created_at,
        last_attached_at, closed_at, exit_reason, active_connection_count
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)
    `).run(
      session.id,
      session.ownerUserId,
      session.displayName,
      session.status,
      session.cwd,
      session.shell,
      session.startupCommand,
      session.platform,
      session.tmuxSessionName,
      session.createdAt,
    );
  }

  listTerminalSessionsForUser(userId) {
    return this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        cwd,
        shell,
        startup_command AS startupCommand,
        platform,
        tmux_session_name AS tmuxSessionName,
        created_at AS createdAt,
        last_attached_at AS lastAttachedAt,
        closed_at AS closedAt,
        exit_reason AS exitReason,
        active_connection_count AS activeConnectionCount
      FROM terminal_sessions
      WHERE owner_user_id = ?
      ORDER BY created_at DESC
    `).all(userId);
  }

  listAllTerminalSessions() {
    return this.db.prepare(`
      SELECT
        s.id,
        s.owner_user_id AS ownerUserId,
        s.display_name AS displayName,
        s.status,
        s.cwd,
        s.shell,
        s.startup_command AS startupCommand,
        s.platform,
        s.tmux_session_name AS tmuxSessionName,
        s.created_at AS createdAt,
        s.last_attached_at AS lastAttachedAt,
        s.closed_at AS closedAt,
        s.exit_reason AS exitReason,
        s.active_connection_count AS activeConnectionCount,
        u.username AS ownerUsername
      FROM terminal_sessions s
      JOIN users u ON u.id = s.owner_user_id
      ORDER BY s.created_at DESC
    `).all();
  }

  getTerminalSessionById(id) {
    return this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        cwd,
        shell,
        startup_command AS startupCommand,
        platform,
        tmux_session_name AS tmuxSessionName,
        created_at AS createdAt,
        last_attached_at AS lastAttachedAt,
        closed_at AS closedAt,
        exit_reason AS exitReason,
        active_connection_count AS activeConnectionCount
      FROM terminal_sessions
      WHERE id = ?
    `).get(id);
  }

  getTerminalAccessGrant(terminalSessionId, userId) {
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        user_id AS userId,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_access_grants
      WHERE terminal_session_id = ?
        AND user_id = ?
    `).get(terminalSessionId, userId);
  }

  listTerminalAccessGrantsForUser(userId) {
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        user_id AS userId,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_access_grants
      WHERE user_id = ?
      ORDER BY updated_at DESC, terminal_session_id ASC
    `).all(userId);
  }

  upsertTerminalAccessGrant(record) {
    this.db.prepare(`
      INSERT INTO terminal_access_grants (
        terminal_session_id, user_id, permissions_json, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(terminal_session_id, user_id) DO UPDATE SET
        permissions_json = excluded.permissions_json,
        updated_at = excluded.updated_at
    `).run(
      record.terminalSessionId,
      record.userId,
      record.permissionsJson,
      record.createdAt,
      record.updatedAt,
    );

    return this.getTerminalAccessGrant(record.terminalSessionId, record.userId);
  }

  deleteTerminalAccessGrant(terminalSessionId, userId) {
    this.db.prepare(`
      DELETE FROM terminal_access_grants
      WHERE terminal_session_id = ?
        AND user_id = ?
    `).run(terminalSessionId, userId);
  }

  countActiveTerminalSessions(userId) {
    const result = this.db.prepare(`
      SELECT COUNT(*) AS count
      FROM terminal_sessions
      WHERE owner_user_id = ?
        AND status NOT IN ('EXITED', 'ERROR')
    `).get(userId);
    return result.count;
  }

  updateTerminalSessionState(id, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return;
    }

    const assignments = keys.map((key) => `${camelToSnake(key)} = ?`).join(', ');
    const values = keys.map((key) => fields[key]);
    values.push(id);

    this.db.prepare(`
      UPDATE terminal_sessions
      SET ${assignments}
      WHERE id = ?
    `).run(...values);
  }

  deleteTerminalSession(id) {
    this.db.prepare(`
      DELETE FROM attach_tokens
      WHERE terminal_session_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM terminal_access_grants
      WHERE terminal_session_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM terminal_sessions
      WHERE id = ?
    `).run(id);
  }

  createAttachToken(record) {
    this.db.prepare(`
      INSERT INTO attach_tokens (
        id, terminal_session_id, user_id, token_hash, created_at, expires_at, used_at
      )
      VALUES (?, ?, ?, ?, ?, ?, NULL)
    `).run(
      record.id,
      record.terminalSessionId,
      record.userId,
      record.tokenHash,
      record.createdAt,
      record.expiresAt,
    );
  }

  getAttachTokenByHash(tokenHash) {
    return this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS terminalSessionId,
        user_id AS userId,
        token_hash AS tokenHash,
        created_at AS createdAt,
        expires_at AS expiresAt,
        used_at AS usedAt
      FROM attach_tokens
      WHERE token_hash = ?
    `).get(tokenHash);
  }

  markAttachTokenUsed(id, timestamp) {
    this.db.prepare(`
      UPDATE attach_tokens
      SET used_at = ?
      WHERE id = ?
    `).run(timestamp, id);
  }

  insertAuditLog(record) {
    this.db.prepare(`
      INSERT INTO audit_logs (
        id, user_id, event_type, target_type, target_id, result, ip_address, user_agent, metadata_json, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.userId,
      record.eventType,
      record.targetType,
      record.targetId,
      record.result,
      record.ipAddress,
      record.userAgent,
      record.metadataJson,
      record.createdAt,
    );
  }
}

function camelToSnake(value) {
  return value.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`);
}

module.exports = {
  AppDatabase,
};
