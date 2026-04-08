const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword } = require('./security');
const {
  BUILTIN_ROLES,
  defaultPermissionsForRole,
  parsePermissionsJson,
  parseRoleKeysJson,
  parseTerminalAccessJson,
  PERMISSION_KEYS,
  pickPrimaryRole,
  stringifyPermissions,
  stringifyRoleKeys,
  stringifyTerminalAccessPermissions,
} = require('./permissions');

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
        must_change_password INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        key TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        permissions_json TEXT NOT NULL DEFAULT '{}',
        is_system_role INTEGER NOT NULL DEFAULT 0,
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
        runtime_mode TEXT NOT NULL DEFAULT 'workspace',
        startup_command TEXT NOT NULL DEFAULT '',
        external_service_url TEXT NOT NULL DEFAULT '',
        proxy_port INTEGER,
        proxy_path TEXT NOT NULL DEFAULT '',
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

      CREATE TABLE IF NOT EXISTS terminal_role_access_grants (
        terminal_session_id TEXT NOT NULL,
        role_key TEXT NOT NULL,
        permissions_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (terminal_session_id, role_key),
        FOREIGN KEY (terminal_session_id) REFERENCES terminal_sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (role_key) REFERENCES roles(key) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS terminal_service_proxies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        terminal_session_id TEXT NOT NULL,
        proxy_path TEXT NOT NULL,
        proxy_port INTEGER NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (terminal_session_id) REFERENCES terminal_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS system_service_proxies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        terminal_session_id TEXT,
        proxy_path TEXT NOT NULL,
        target_url TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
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

      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    this.ensureUserColumns();
    this.ensureRoleColumns();
    this.ensureRoleIndexes();
    this.ensureBuiltinRoles();
    this.ensureUserRoleAssignments();
    this.ensureUserRoleRecords();
    this.synchronizeUserRoleAssignments();
    this.ensureTerminalRoleAccessIndexes();
    this.ensureTerminalSessionColumns();
    this.ensureTerminalServiceProxyIndexes();
    this.migrateLegacyTerminalServiceProxies();
    this.ensureSystemServiceProxyColumns();
    this.ensureSystemServiceProxyIndexes();
    this.migrateLegacySystemServiceProxies();
    this.pruneDanglingManagedServiceProxies();
    this.migrateLegacyUserTerminalAccessGrants();
    this.normalizeTerminalSessionDisplayNames();
    this.ensureTerminalSessionNameUniqueness();

    this.ensureAdminUser();
  }

  ensureTerminalSessionColumns() {
    const columns = this.db.prepare(`PRAGMA table_info(terminal_sessions)`).all();
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('runtime_mode')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN runtime_mode TEXT NOT NULL DEFAULT 'workspace'
      `);
    }
    if (!names.has('startup_command')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN startup_command TEXT NOT NULL DEFAULT ''
      `);
    }
    if (!names.has('external_service_url')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN external_service_url TEXT NOT NULL DEFAULT ''
      `);
    }
    if (!names.has('proxy_port')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN proxy_port INTEGER
      `);
    }
    if (!names.has('proxy_path')) {
      this.db.exec(`
        ALTER TABLE terminal_sessions
        ADD COLUMN proxy_path TEXT NOT NULL DEFAULT ''
      `);
    }
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_sessions_proxy_path_nocase
      ON terminal_sessions (proxy_path COLLATE NOCASE)
      WHERE proxy_path IS NOT NULL AND proxy_path != ''
    `);
  }

  ensureTerminalServiceProxyIndexes() {
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_service_proxies_path_nocase
      ON terminal_service_proxies (proxy_path COLLATE NOCASE)
    `);
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_terminal_service_proxies_session_sort
      ON terminal_service_proxies (terminal_session_id, sort_order ASC, id ASC)
    `);
  }

  ensureTerminalRoleAccessIndexes() {
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_terminal_role_access_grants_role
      ON terminal_role_access_grants (role_key, updated_at DESC, terminal_session_id ASC)
    `);
  }

  migrateLegacyUserTerminalAccessGrants() {
    const hasRoleGrants = this.db.prepare(`
      SELECT 1
      FROM terminal_role_access_grants
      LIMIT 1
    `).get();
    if (hasRoleGrants) {
      return;
    }

    const legacyGrants = this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        user_id AS userId,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_access_grants
      ORDER BY updated_at DESC, terminal_session_id ASC, user_id ASC
    `).all();
    if (legacyGrants.length === 0) {
      return;
    }

    const mergedGrants = new Map();
    for (const grant of legacyGrants) {
      const user = this.getUserById(grant.userId);
      if (!user) {
        continue;
      }

      const permissions = parseTerminalAccessJson(grant.permissionsJson);
      const roleKeys = parseRoleKeysJson(user.roleKeysJson, user.role).filter((roleKey) => roleKey !== 'admin');
      for (const roleKey of roleKeys) {
        const mapKey = `${grant.terminalSessionId}:${roleKey}`;
        const previous = mergedGrants.get(mapKey);
        mergedGrants.set(mapKey, {
          terminalSessionId: grant.terminalSessionId,
          roleKey,
          permissions: mergeTerminalAccessPermissions(previous?.permissions, permissions),
          createdAt: previous?.createdAt || grant.createdAt,
          updatedAt: grant.updatedAt,
        });
      }
    }

    for (const grant of mergedGrants.values()) {
      this.upsertTerminalRoleAccessGrant({
        terminalSessionId: grant.terminalSessionId,
        roleKey: grant.roleKey,
        permissionsJson: stringifyTerminalAccessPermissions(grant.permissions),
        createdAt: grant.createdAt,
        updatedAt: grant.updatedAt,
      });
    }
  }

  ensureSystemServiceProxyIndexes() {
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_system_service_proxies_path_nocase
      ON system_service_proxies (proxy_path COLLATE NOCASE)
    `);
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_system_service_proxies_sort
      ON system_service_proxies (sort_order ASC, id ASC)
    `);
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_system_service_proxies_session_sort
      ON system_service_proxies (terminal_session_id, sort_order ASC, id ASC)
    `);
  }

  ensureSystemServiceProxyColumns() {
    const columns = this.db.prepare(`PRAGMA table_info(system_service_proxies)`).all();
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('terminal_session_id')) {
      this.db.exec(`
        ALTER TABLE system_service_proxies
        ADD COLUMN terminal_session_id TEXT
      `);
    }
  }

  pruneDanglingManagedServiceProxies() {
    this.db.prepare(`
      DELETE FROM system_service_proxies
      WHERE terminal_session_id IS NOT NULL
        AND terminal_session_id != ''
        AND terminal_session_id NOT IN (
          SELECT id
          FROM terminal_sessions
        )
    `).run();
  }

  migrateLegacyTerminalServiceProxies() {
    const legacyRows = this.db.prepare(`
      SELECT
        id AS sessionId,
        proxy_path AS proxyPath,
        proxy_port AS proxyPort,
        created_at AS createdAt
      FROM terminal_sessions
      WHERE proxy_path IS NOT NULL
        AND proxy_path != ''
        AND proxy_port IS NOT NULL
      ORDER BY created_at ASC
    `).all();

    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO terminal_service_proxies (
        terminal_session_id, proxy_path, proxy_port, sort_order, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const hasRows = this.db.prepare(`
      SELECT COUNT(*) AS count
      FROM terminal_service_proxies
      WHERE terminal_session_id = ?
    `);

    for (const row of legacyRows) {
      if (Number(hasRows.get(row.sessionId)?.count || 0) > 0) {
        continue;
      }
      const timestamp = row.createdAt || new Date().toISOString();
      insert.run(row.sessionId, row.proxyPath, row.proxyPort, 0, timestamp, timestamp);
    }
  }

  migrateLegacySystemServiceProxies() {
    const rows = this.db.prepare(`
      SELECT
        p.terminal_session_id AS terminalSessionId,
        p.proxy_path AS proxyPath,
        p.proxy_port AS proxyPort,
        p.sort_order AS sortOrder,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt
      FROM terminal_service_proxies p
      WHERE p.proxy_path IS NOT NULL
        AND p.proxy_path != ''
      ORDER BY p.terminal_session_id ASC, p.sort_order ASC, p.id ASC
    `).all();
    if (rows.length === 0) {
      return;
    }

    const findExisting = this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS terminalSessionId,
        target_url AS targetUrl
      FROM system_service_proxies
      WHERE proxy_path = ?
      COLLATE NOCASE
      LIMIT 1
    `);
    const updateOwnership = this.db.prepare(`
      UPDATE system_service_proxies
      SET terminal_session_id = ?, updated_at = ?
      WHERE id = ?
    `);
    const insert = this.db.prepare(`
      INSERT INTO system_service_proxies (
        terminal_session_id, proxy_path, target_url, sort_order, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      rows.forEach((row) => {
        const timestamp = row.updatedAt || row.createdAt || new Date().toISOString();
        const targetUrl = `http://127.0.0.1:${row.proxyPort}${row.proxyPath}`;
        const existing = findExisting.get(row.proxyPath);
        if (existing) {
          if (!existing.terminalSessionId && String(existing.targetUrl || '') === targetUrl) {
            updateOwnership.run(row.terminalSessionId, timestamp, existing.id);
          }
          return;
        }
        insert.run(
          row.terminalSessionId,
          row.proxyPath,
          targetUrl,
          Number.isInteger(row.sortOrder) ? row.sortOrder : 0,
          timestamp,
          timestamp,
        );
      });
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  ensureTerminalSessionNameUniqueness() {
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_sessions_owner_display_name_nocase
      ON terminal_sessions (owner_user_id, display_name COLLATE NOCASE)
    `);
  }

  normalizeTerminalSessionDisplayNames() {
    const rows = this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        created_at AS createdAt
      FROM terminal_sessions
      ORDER BY owner_user_id ASC, datetime(created_at) DESC, id DESC
    `).all();

    const grouped = new Map();
    for (const row of rows) {
      const key = terminalDisplayNameKey(row.ownerUserId, row.displayName);
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key).push(row);
    }

    for (const group of grouped.values()) {
      if (group.length <= 1) {
        continue;
      }

      const keeper = pickTerminalDisplayNameKeeper(group);
      const reservedNames = new Set(rows
        .filter((row) => row.ownerUserId === keeper.ownerUserId)
        .map((row) => normalizeTerminalDisplayName(row.displayName)));

      for (const row of group) {
        if (row.id === keeper.id) {
          continue;
        }

        if (['EXITED', 'ERROR'].includes(row.status)) {
          this.deleteTerminalSession(row.id);
          continue;
        }

        const renamed = nextUniqueTerminalDisplayName(row.displayName, reservedNames);
        reservedNames.add(normalizeTerminalDisplayName(renamed));
        this.updateTerminalSessionState(row.id, { displayName: renamed });
      }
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
    if (!names.has('must_change_password')) {
      this.db.exec(`
        ALTER TABLE users
        ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
      `);
    }
    if (!names.has('role_keys_json')) {
      this.db.exec(`
        ALTER TABLE users
        ADD COLUMN role_keys_json TEXT NOT NULL DEFAULT '[]'
      `);
    }
  }

  ensureUserRoleAssignments() {
    const rows = this.db.prepare(`
      SELECT
        id,
        role,
        role_keys_json AS roleKeysJson
      FROM users
      ORDER BY id ASC
    `).all();

    const update = this.db.prepare(`
      UPDATE users
      SET role_keys_json = ?
      WHERE id = ?
    `);

    for (const row of rows) {
      const roleKeys = parseRoleKeysJson(row.roleKeysJson, row.role || 'member');
      update.run(stringifyRoleKeys(roleKeys, row.role || 'member'), row.id);
    }
  }

  ensureRoleColumns() {
    const columns = this.db.prepare(`PRAGMA table_info(roles)`).all();
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('label')) {
      this.db.exec(`
        ALTER TABLE roles
        ADD COLUMN label TEXT NOT NULL DEFAULT '角色'
      `);
    }
    if (!names.has('permissions_json')) {
      this.db.exec(`
        ALTER TABLE roles
        ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{}'
      `);
    }
    if (!names.has('is_system_role')) {
      this.db.exec(`
        ALTER TABLE roles
        ADD COLUMN is_system_role INTEGER NOT NULL DEFAULT 0
      `);
    }
  }

  ensureRoleIndexes() {
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_label_nocase
      ON roles (label COLLATE NOCASE)
    `);
  }

  ensureBuiltinRoles() {
    const now = new Date().toISOString();
    for (const role of BUILTIN_ROLES) {
      const permissionsJson = stringifyPermissions(defaultPermissionsForRole(role.key), role.key);
      this.db.prepare(`
        INSERT INTO roles (key, label, permissions_json, is_system_role, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          label = CASE WHEN excluded.key = 'admin' THEN excluded.label ELSE roles.label END,
          permissions_json = CASE WHEN excluded.key = 'admin' THEN excluded.permissions_json ELSE roles.permissions_json END,
          is_system_role = excluded.is_system_role,
          updated_at = CASE WHEN excluded.key = 'admin' THEN excluded.updated_at ELSE roles.updated_at END
      `).run(
        role.key,
        role.label,
        permissionsJson,
        role.systemRole ? 1 : 0,
        now,
        now,
      );
    }

    this.db.prepare(`
      UPDATE users
      SET permissions_json = ?, updated_at = COALESCE(updated_at, ?)
      WHERE role = 'admin'
    `).run(
      stringifyPermissions({}, 'admin'),
      now,
    );
  }

  ensureUserRoleRecords() {
    const rows = this.listUsers();

    const seen = new Set();
    for (const row of rows) {
      for (const roleKey of parseRoleKeysJson(row.roleKeysJson, row.role || 'member')) {
        if (seen.has(roleKey) || this.getRoleByKey(roleKey)) {
          seen.add(roleKey);
          continue;
        }
        seen.add(roleKey);
        const now = new Date().toISOString();
        this.db.prepare(`
          INSERT INTO roles (key, label, permissions_json, is_system_role, created_at, updated_at)
          VALUES (?, ?, ?, 0, ?, ?)
        `).run(
          roleKey,
          legacyRoleLabel(roleKey),
          row.permissionsJson || stringifyPermissions(defaultPermissionsForRole(roleKey), roleKey),
          now,
          now,
        );
      }
    }
  }

  synchronizeUserRoleAssignments() {
    const users = this.listUsers();
    for (const user of users) {
      const roleKeys = parseRoleKeysJson(user.roleKeysJson, user.role || 'member');
      const primaryRole = pickPrimaryRole(roleKeys);
      const permissions = buildCombinedPermissionsForRoleKeys(roleKeys, this);
      this.db.prepare(`
        UPDATE users
        SET role = ?, role_keys_json = ?, permissions_json = ?, updated_at = COALESCE(updated_at, ?)
        WHERE id = ?
      `).run(
        primaryRole,
        stringifyRoleKeys(roleKeys, primaryRole),
        stringifyPermissions(permissions, primaryRole),
        user.updatedAt || new Date().toISOString(),
        user.id,
      );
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
      INSERT INTO users (username, password_hash, role, role_keys_json, permissions_json, must_change_password, created_at, updated_at)
      VALUES (?, ?, 'admin', ?, ?, 0, ?, ?)
    `).run(
      this.config.adminUsername,
      passwordHash,
      stringifyRoleKeys(['admin'], 'admin'),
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
        role_keys_json AS roleKeysJson,
        permissions_json AS permissionsJson,
        must_change_password AS mustChangePassword,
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
        role_keys_json AS roleKeysJson,
        permissions_json AS permissionsJson,
        must_change_password AS mustChangePassword,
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
        role_keys_json AS roleKeysJson,
        permissions_json AS permissionsJson,
        must_change_password AS mustChangePassword,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM users
      ORDER BY id ASC
    `).all();
  }

  updateUserPassword(id, passwordHash, updatedAt) {
    this.db.prepare(`
      UPDATE users
      SET password_hash = ?, must_change_password = 0, updated_at = ?
      WHERE id = ?
    `).run(passwordHash, updatedAt, id);
  }

  createUser(user) {
    const roleKeysJson = user.roleKeysJson || stringifyRoleKeys([user.role], user.role || 'member');
    const result = this.db.prepare(`
      INSERT INTO users (username, password_hash, role, role_keys_json, permissions_json, must_change_password, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.username,
      user.passwordHash,
      user.role,
      roleKeysJson,
      user.permissionsJson,
      user.mustChangePassword ? 1 : 0,
      user.createdAt,
      user.updatedAt,
    );

    return this.getUserById(result.lastInsertRowid);
  }

  getRoleByKey(key) {
    const role = this.db.prepare(`
      SELECT
        key,
        label,
        permissions_json AS permissionsJson,
        is_system_role AS systemRole,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM roles
      WHERE key = ?
    `).get(key);
    if (!role) {
      return role;
    }
    return {
      ...role,
      assignedUserCount: this.countUsersByRole(role.key),
    };
  }

  listRoles() {
    return this.db.prepare(`
      SELECT
        key,
        label,
        permissions_json AS permissionsJson,
        is_system_role AS systemRole,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM roles
      ORDER BY
        CASE key
          WHEN 'admin' THEN 0
          WHEN 'member' THEN 1
          ELSE 2
        END ASC,
        LOWER(label) ASC,
        LOWER(key) ASC
    `).all().map((role) => ({
      ...role,
      assignedUserCount: this.countUsersByRole(role.key),
    }));
  }

  createRole(role) {
    this.db.prepare(`
      INSERT INTO roles (key, label, permissions_json, is_system_role, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      role.key,
      role.label,
      role.permissionsJson,
      role.systemRole ? 1 : 0,
      role.createdAt,
      role.updatedAt,
    );

    return this.getRoleByKey(role.key);
  }

  updateRole(key, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return this.getRoleByKey(key);
    }

    const assignments = keys.map((field) => `${camelToSnake(field)} = ?`).join(', ');
    const values = keys.map((field) => normalizeSqlValue(fields[field]));
    values.push(key);

    this.db.prepare(`
      UPDATE roles
      SET ${assignments}
      WHERE key = ?
    `).run(...values);

    return this.getRoleByKey(key);
  }

  updateUsersPermissionsByRole(roleKey, permissionsJson, updatedAt) {
    const users = this.listUsers().filter((user) => parseRoleKeysJson(user.roleKeysJson, user.role).includes(roleKey));
    for (const user of users) {
      const roleKeys = parseRoleKeysJson(user.roleKeysJson, user.role);
      const primaryRole = pickPrimaryRole(roleKeys);
      const permissions = buildCombinedPermissionsForRoleKeys(roleKeys, this);
      this.updateUser(user.id, {
        permissionsJson: stringifyPermissions(permissions, primaryRole),
        role: primaryRole,
        roleKeysJson: stringifyRoleKeys(roleKeys, primaryRole),
        updatedAt,
      });
    }
  }

  countUsersByRole(roleKey) {
    return this.listUsers().filter((user) => parseRoleKeysJson(user.roleKeysJson, user.role).includes(roleKey)).length;
  }

  deleteRole(key) {
    this.db.prepare(`
      DELETE FROM roles
      WHERE key = ?
    `).run(key);
  }

  countTerminalSessionsOwnedByUser(userId) {
    const result = this.db.prepare(`
      SELECT COUNT(*) AS count
      FROM terminal_sessions
      WHERE owner_user_id = ?
    `).get(userId);
    return result.count;
  }

  deleteUser(id) {
    this.db.prepare(`
      DELETE FROM attach_tokens
      WHERE user_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM auth_sessions
      WHERE user_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM terminal_access_grants
      WHERE user_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM audit_logs
      WHERE user_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM users
      WHERE id = ?
    `).run(id);
  }

  updateUser(id, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) {
      return this.getUserById(id);
    }

    const assignments = keys.map((key) => `${camelToSnake(key)} = ?`).join(', ');
    const values = keys.map((key) => normalizeSqlValue(fields[key]));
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
        s.created_at AS sessionCreatedAt,
        s.last_seen_at AS sessionLastSeenAt,
        s.expires_at AS sessionExpiresAt,
        s.revoked_at AS sessionRevokedAt,
        s.ip_address AS sessionIpAddress,
        s.user_agent AS sessionUserAgent,
        u.id AS id,
        u.username AS username,
        u.password_hash AS passwordHash,
        u.role AS role,
        u.role_keys_json AS roleKeysJson,
        u.permissions_json AS permissionsJson,
        u.must_change_password AS mustChangePassword,
        u.created_at AS createdAt,
        u.updated_at AS updatedAt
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
        id, owner_user_id, display_name, status, cwd, shell, runtime_mode, startup_command, external_service_url, proxy_port, proxy_path, platform, tmux_session_name, created_at,
        last_attached_at, closed_at, exit_reason, active_connection_count
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)
    `).run(
      session.id,
      session.ownerUserId,
      session.displayName,
      session.status,
      session.cwd,
      session.shell,
      session.runtimeMode || 'workspace',
      session.startupCommand || '',
      session.externalServiceUrl || '',
      normalizeSqlValue(session.proxyPort),
      session.proxyPath || '',
      session.platform,
      session.tmuxSessionName,
      session.createdAt,
    );
  }

  listTerminalServiceProxiesForSession(sessionId) {
    return this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS terminalSessionId,
        proxy_path AS proxyPath,
        target_url AS targetUrl,
        sort_order AS sortOrder,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM system_service_proxies
      WHERE terminal_session_id = ?
      ORDER BY sort_order ASC, id ASC
    `).all(sessionId);
  }

  listTerminalServiceProxiesForSessions(sessionIds) {
    const normalizedIds = [...new Set((Array.isArray(sessionIds) ? sessionIds : [])
      .map((sessionId) => String(sessionId || '').trim())
      .filter(Boolean))];
    if (normalizedIds.length === 0) {
      return [];
    }

    const placeholders = normalizedIds.map(() => '?').join(', ');
    return this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS terminalSessionId,
        proxy_path AS proxyPath,
        target_url AS targetUrl,
        sort_order AS sortOrder,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM system_service_proxies
      WHERE terminal_session_id IN (${placeholders})
      ORDER BY terminal_session_id ASC, sort_order ASC, id ASC
    `).all(...normalizedIds);
  }

  replaceTerminalServiceProxies(sessionId, proxies, updatedAt = new Date().toISOString()) {
    const normalizedSessionId = String(sessionId || '').trim();
    const entries = (Array.isArray(proxies) ? proxies : []).map((proxy, index) => ({
      proxyPath: String(proxy?.proxyPath || '').trim(),
      targetUrl: String(proxy?.targetUrl || '').trim(),
      sortOrder: Number.isInteger(proxy?.sortOrder) ? proxy.sortOrder : index,
    }));
    const insert = this.db.prepare(`
      INSERT INTO system_service_proxies (
        terminal_session_id, proxy_path, target_url, sort_order, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        DELETE FROM system_service_proxies
        WHERE terminal_session_id = ?
      `).run(normalizedSessionId);

      entries.forEach((proxy, index) => {
        insert.run(
          normalizedSessionId,
          proxy.proxyPath,
          proxy.targetUrl,
          Number.isInteger(proxy.sortOrder) ? proxy.sortOrder : index,
          updatedAt,
          updatedAt,
        );
      });
      this.syncTerminalSessionProxyMirror(normalizedSessionId);

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listSystemServiceProxies() {
    return this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS ownerSessionId,
        proxy_path AS proxyPath,
        target_url AS targetUrl,
        sort_order AS sortOrder,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM system_service_proxies
      WHERE terminal_session_id IS NULL
         OR terminal_session_id = ''
      ORDER BY sort_order ASC, id ASC
    `).all();
  }

  replaceSystemServiceProxies(proxies, updatedAt = new Date().toISOString()) {
    const entries = (Array.isArray(proxies) ? proxies : []).map((proxy, index) => ({
      proxyPath: String(proxy?.proxyPath || '').trim(),
      targetUrl: String(proxy?.targetUrl || '').trim(),
      sortOrder: Number.isInteger(proxy?.sortOrder) ? proxy.sortOrder : index,
    }));
    const insert = this.db.prepare(`
      INSERT INTO system_service_proxies (
        terminal_session_id, proxy_path, target_url, sort_order, created_at, updated_at
      )
      VALUES (NULL, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        DELETE FROM system_service_proxies
        WHERE terminal_session_id IS NULL
           OR terminal_session_id = ''
      `).run();

      entries.forEach((proxy, index) => {
        insert.run(
          proxy.proxyPath,
          proxy.targetUrl,
          Number.isInteger(proxy.sortOrder) ? proxy.sortOrder : index,
          updatedAt,
          updatedAt,
        );
      });

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listManagedServiceProxies() {
    return this.db.prepare(`
      SELECT
        p.id,
        p.terminal_session_id AS ownerSessionId,
        p.proxy_path AS proxyPath,
        p.target_url AS targetUrl,
        p.sort_order AS sortOrder,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        s.display_name AS ownerDisplayName,
        s.owner_user_id AS ownerUserId,
        u.username AS ownerUsername
      FROM system_service_proxies p
      LEFT JOIN terminal_sessions s ON s.id = p.terminal_session_id
      LEFT JOIN users u ON u.id = s.owner_user_id
      ORDER BY p.proxy_path COLLATE NOCASE ASC, p.sort_order ASC, p.id ASC
    `).all();
  }

  replaceManagedServiceProxies(proxies, updatedAt = new Date().toISOString()) {
    const entries = (Array.isArray(proxies) ? proxies : []).map((proxy, index) => ({
      ownerSessionId: String(proxy?.ownerSessionId || '').trim() || null,
      proxyPath: String(proxy?.proxyPath || '').trim(),
      targetUrl: String(proxy?.targetUrl || '').trim(),
      sortOrder: Number.isInteger(proxy?.sortOrder) ? proxy.sortOrder : index,
    }));
    const insert = this.db.prepare(`
      INSERT INTO system_service_proxies (
        terminal_session_id, proxy_path, target_url, sort_order, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        DELETE FROM system_service_proxies
      `).run();

      entries.forEach((proxy, index) => {
        insert.run(
          proxy.ownerSessionId,
          proxy.proxyPath,
          proxy.targetUrl,
          Number.isInteger(proxy.sortOrder) ? proxy.sortOrder : index,
          updatedAt,
          updatedAt,
        );
      });

      this.syncAllTerminalSessionProxyMirrors();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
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
        runtime_mode AS runtimeMode,
        startup_command AS startupCommand,
        external_service_url AS externalServiceUrl,
        proxy_port AS proxyPort,
        proxy_path AS proxyPath,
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
        s.runtime_mode AS runtimeMode,
        s.startup_command AS startupCommand,
        s.external_service_url AS externalServiceUrl,
        s.proxy_port AS proxyPort,
        s.proxy_path AS proxyPath,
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
        runtime_mode AS runtimeMode,
        startup_command AS startupCommand,
        external_service_url AS externalServiceUrl,
        proxy_port AS proxyPort,
        proxy_path AS proxyPath,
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

  getTerminalSessionByOwnerAndName(ownerUserId, displayName, excludeId = null) {
    const normalizedExcludeId = excludeId ? String(excludeId) : null;
    return this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        cwd,
        shell,
        runtime_mode AS runtimeMode,
        startup_command AS startupCommand,
        external_service_url AS externalServiceUrl,
        proxy_port AS proxyPort,
        proxy_path AS proxyPath,
        platform,
        tmux_session_name AS tmuxSessionName,
        created_at AS createdAt,
        last_attached_at AS lastAttachedAt,
        closed_at AS closedAt,
        exit_reason AS exitReason,
        active_connection_count AS activeConnectionCount
      FROM terminal_sessions
      WHERE owner_user_id = ?
        AND display_name = ?
        COLLATE NOCASE
        AND (? IS NULL OR id != ?)
      LIMIT 1
    `).get(ownerUserId, displayName, normalizedExcludeId, normalizedExcludeId);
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

  getTerminalRoleAccessGrant(terminalSessionId, roleKey) {
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        role_key AS roleKey,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_role_access_grants
      WHERE terminal_session_id = ?
        AND role_key = ?
    `).get(terminalSessionId, roleKey);
  }

  listTerminalRoleAccessGrantsForRole(roleKey) {
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        role_key AS roleKey,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_role_access_grants
      WHERE role_key = ?
      ORDER BY updated_at DESC, terminal_session_id ASC
    `).all(roleKey);
  }

  listTerminalRoleAccessGrantsForRoles(roleKeys) {
    const normalizedRoleKeys = [...new Set((Array.isArray(roleKeys) ? roleKeys : []).filter(Boolean))];
    if (normalizedRoleKeys.length === 0) {
      return [];
    }

    const placeholders = normalizedRoleKeys.map(() => '?').join(', ');
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        role_key AS roleKey,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_role_access_grants
      WHERE role_key IN (${placeholders})
      ORDER BY updated_at DESC, terminal_session_id ASC, role_key ASC
    `).all(...normalizedRoleKeys);
  }

  listTerminalRoleAccessGrantsForSessionAndRoles(terminalSessionId, roleKeys) {
    const normalizedRoleKeys = [...new Set((Array.isArray(roleKeys) ? roleKeys : []).filter(Boolean))];
    if (normalizedRoleKeys.length === 0) {
      return [];
    }

    const placeholders = normalizedRoleKeys.map(() => '?').join(', ');
    return this.db.prepare(`
      SELECT
        terminal_session_id AS terminalSessionId,
        role_key AS roleKey,
        permissions_json AS permissionsJson,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM terminal_role_access_grants
      WHERE terminal_session_id = ?
        AND role_key IN (${placeholders})
      ORDER BY updated_at DESC, role_key ASC
    `).all(terminalSessionId, ...normalizedRoleKeys);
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

  upsertTerminalRoleAccessGrant(record) {
    this.db.prepare(`
      INSERT INTO terminal_role_access_grants (
        terminal_session_id, role_key, permissions_json, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(terminal_session_id, role_key) DO UPDATE SET
        permissions_json = excluded.permissions_json,
        updated_at = excluded.updated_at
    `).run(
      record.terminalSessionId,
      record.roleKey,
      record.permissionsJson,
      record.createdAt,
      record.updatedAt,
    );

    return this.getTerminalRoleAccessGrant(record.terminalSessionId, record.roleKey);
  }

  deleteTerminalAccessGrant(terminalSessionId, userId) {
    this.db.prepare(`
      DELETE FROM terminal_access_grants
      WHERE terminal_session_id = ?
        AND user_id = ?
    `).run(terminalSessionId, userId);
  }

  deleteTerminalRoleAccessGrant(terminalSessionId, roleKey) {
    this.db.prepare(`
      DELETE FROM terminal_role_access_grants
      WHERE terminal_session_id = ?
        AND role_key = ?
    `).run(terminalSessionId, roleKey);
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

  syncTerminalSessionProxyMirror(sessionId) {
    const normalizedSessionId = String(sessionId || '').trim();
    if (!normalizedSessionId) {
      return;
    }
    const primaryProxy = this.db.prepare(`
      SELECT
        proxy_path AS proxyPath,
        target_url AS targetUrl
      FROM system_service_proxies
      WHERE terminal_session_id = ?
      ORDER BY sort_order ASC, id ASC
      LIMIT 1
    `).get(normalizedSessionId);

    this.db.prepare(`
      UPDATE terminal_sessions
      SET proxy_path = ?, proxy_port = ?
      WHERE id = ?
    `).run(
      primaryProxy?.proxyPath || '',
      normalizeSqlValue(extractProxyPortFromTargetUrl(primaryProxy?.targetUrl || '')),
      normalizedSessionId,
    );
  }

  syncAllTerminalSessionProxyMirrors() {
    const sessionIds = this.db.prepare(`
      SELECT id
      FROM terminal_sessions
      ORDER BY created_at ASC, id ASC
    `).all();
    for (const row of sessionIds) {
      this.syncTerminalSessionProxyMirror(row.id);
    }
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
      DELETE FROM terminal_role_access_grants
      WHERE terminal_session_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM system_service_proxies
      WHERE terminal_session_id = ?
    `).run(id);

    this.db.prepare(`
      DELETE FROM terminal_sessions
      WHERE id = ?
    `).run(id);
  }

  getTerminalSessionByProxyPath(proxyPath) {
    return this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        cwd,
        shell,
        runtime_mode AS runtimeMode,
        startup_command AS startupCommand,
        external_service_url AS externalServiceUrl,
        proxy_port AS proxyPort,
        proxy_path AS proxyPath,
        platform,
        tmux_session_name AS tmuxSessionName,
        created_at AS createdAt,
        last_attached_at AS lastAttachedAt,
        closed_at AS closedAt,
        exit_reason AS exitReason,
        active_connection_count AS activeConnectionCount
      FROM terminal_sessions
      WHERE proxy_path = ?
      COLLATE NOCASE
      LIMIT 1
    `).get(proxyPath);
  }

  getTerminalServiceProxyByPath(proxyPath) {
    return this.db.prepare(`
      SELECT
        p.id,
        p.terminal_session_id AS terminalSessionId,
        p.proxy_path AS proxyPath,
        p.target_url AS targetUrl,
        p.sort_order AS sortOrder,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        s.id AS sessionId,
        s.owner_user_id AS ownerUserId,
        s.display_name AS displayName,
        s.status,
        s.cwd,
        s.shell,
        s.runtime_mode AS runtimeMode,
        s.startup_command AS startupCommand,
        s.external_service_url AS externalServiceUrl,
        s.platform,
        s.tmux_session_name AS tmuxSessionName,
        s.created_at AS sessionCreatedAt,
        s.last_attached_at AS lastAttachedAt,
        s.closed_at AS closedAt,
        s.exit_reason AS exitReason,
        s.active_connection_count AS activeConnectionCount
      FROM system_service_proxies p
      JOIN terminal_sessions s ON s.id = p.terminal_session_id
      WHERE p.proxy_path = ?
      COLLATE NOCASE
      LIMIT 1
    `).get(proxyPath);
  }

  getSystemServiceProxyByPath(proxyPath) {
    return this.db.prepare(`
      SELECT
        id,
        terminal_session_id AS ownerSessionId,
        proxy_path AS proxyPath,
        target_url AS targetUrl,
        sort_order AS sortOrder,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM system_service_proxies
      WHERE proxy_path = ?
        AND (terminal_session_id IS NULL OR terminal_session_id = '')
      COLLATE NOCASE
      LIMIT 1
    `).get(proxyPath);
  }

  getManagedServiceProxyByPath(proxyPath) {
    return this.db.prepare(`
      SELECT
        p.id,
        p.terminal_session_id AS ownerSessionId,
        p.proxy_path AS proxyPath,
        p.target_url AS targetUrl,
        p.sort_order AS sortOrder,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        s.display_name AS ownerDisplayName,
        s.owner_user_id AS ownerUserId,
        u.username AS ownerUsername
      FROM system_service_proxies p
      LEFT JOIN terminal_sessions s ON s.id = p.terminal_session_id
      LEFT JOIN users u ON u.id = s.owner_user_id
      WHERE p.proxy_path = ?
      COLLATE NOCASE
      LIMIT 1
    `).get(proxyPath);
  }

  listConfiguredProxySessions() {
    return this.db.prepare(`
      SELECT
        id,
        owner_user_id AS ownerUserId,
        display_name AS displayName,
        status,
        cwd,
        shell,
        runtime_mode AS runtimeMode,
        startup_command AS startupCommand,
        external_service_url AS externalServiceUrl,
        proxy_port AS proxyPort,
        proxy_path AS proxyPath,
        platform,
        tmux_session_name AS tmuxSessionName,
        created_at AS createdAt,
        last_attached_at AS lastAttachedAt,
        closed_at AS closedAt,
        exit_reason AS exitReason,
        active_connection_count AS activeConnectionCount
      FROM terminal_sessions
      WHERE proxy_path IS NOT NULL
        AND proxy_path != ''
      ORDER BY created_at DESC
    `).all();
  }

  listConfiguredTerminalServiceProxies() {
    return this.db.prepare(`
      SELECT
        p.id,
        p.terminal_session_id AS terminalSessionId,
        p.proxy_path AS proxyPath,
        p.target_url AS targetUrl,
        p.sort_order AS sortOrder,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        s.owner_user_id AS ownerUserId,
        s.display_name AS displayName,
        s.status,
        s.cwd,
        s.shell,
        s.runtime_mode AS runtimeMode,
        s.startup_command AS startupCommand,
        s.external_service_url AS externalServiceUrl,
        s.platform,
        s.tmux_session_name AS tmuxSessionName,
        s.created_at AS sessionCreatedAt,
        s.last_attached_at AS lastAttachedAt,
        s.closed_at AS closedAt,
        s.exit_reason AS exitReason,
        s.active_connection_count AS activeConnectionCount
      FROM system_service_proxies p
      JOIN terminal_sessions s ON s.id = p.terminal_session_id
      WHERE p.terminal_session_id IS NOT NULL
        AND p.terminal_session_id != ''
      ORDER BY p.proxy_path COLLATE NOCASE ASC, p.sort_order ASC, p.id ASC
    `).all();
  }

  getSystemSettings() {
    const rows = this.db.prepare(`
      SELECT key, value, updated_at AS updatedAt
      FROM system_settings
      ORDER BY key ASC
    `).all();
    return rows.reduce((result, row) => {
      result[row.key] = {
        updatedAt: row.updatedAt,
        value: row.value,
      };
      return result;
    }, {});
  }

  upsertSystemSetting({ key, value, updatedAt }) {
    this.db.prepare(`
      INSERT INTO system_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `).run(key, String(value ?? ''), updatedAt);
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

  listAuditLogs(limit = 200) {
    const resolvedLimit = Math.max(1, Math.min(500, Number.parseInt(limit, 10) || 200));
    return this.db.prepare(`
      SELECT
        l.id,
        l.user_id AS userId,
        u.username AS username,
        l.event_type AS eventType,
        l.target_type AS targetType,
        l.target_id AS targetId,
        l.result,
        l.ip_address AS ipAddress,
        l.user_agent AS userAgent,
        l.metadata_json AS metadataJson,
        l.created_at AS createdAt
      FROM audit_logs l
      LEFT JOIN users u ON u.id = l.user_id
      ORDER BY datetime(l.created_at) DESC, l.id DESC
      LIMIT ?
    `).all(resolvedLimit);
  }
}

function camelToSnake(value) {
  return value.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`);
}

function normalizeSqlValue(value) {
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  return value;
}

function terminalDisplayNameKey(ownerUserId, displayName) {
  return `${ownerUserId}:${normalizeTerminalDisplayName(displayName)}`;
}

function normalizeTerminalDisplayName(displayName) {
  return String(displayName || '').trim().toLowerCase();
}

function pickTerminalDisplayNameKeeper(group) {
  const active = group.filter((row) => !['EXITED', 'ERROR'].includes(row.status));
  const candidates = active.length > 0 ? active : group;
  return candidates[0];
}

function nextUniqueTerminalDisplayName(baseName, reservedNames) {
  const original = String(baseName || 'terminal').trim() || 'terminal';
  let index = 2;
  let candidate = `${original} (${index})`;
  while (reservedNames.has(normalizeTerminalDisplayName(candidate))) {
    index += 1;
    candidate = `${original} (${index})`;
  }
  return candidate;
}

function normalizeRoleKey(value) {
  return String(value || 'member').trim().toLowerCase();
}

function legacyRoleLabel(roleKey) {
  if (roleKey === 'admin') {
    return '管理员';
  }
  if (roleKey === 'member') {
    return '成员';
  }
  return roleKey;
}

function buildCombinedPermissionsForRoleKeys(roleKeys, db) {
  const normalizedRoleKeys = parseRoleKeysJson(JSON.stringify(roleKeys), 'member');
  if (normalizedRoleKeys.includes('admin')) {
    return defaultPermissionsForRole('admin');
  }

  const combined = Object.fromEntries(PERMISSION_KEYS.map((permissionKey) => [permissionKey, false]));
  for (const roleKey of normalizedRoleKeys) {
    const roleRecord = db.getRoleByKey(roleKey);
    const rolePermissions = parsePermissionsJson(roleRecord?.permissionsJson, roleKey);
    for (const [permissionKey, enabled] of Object.entries(rolePermissions)) {
      combined[permissionKey] = Boolean(combined[permissionKey] || enabled);
    }
  }
  return combined;
}

function mergeTerminalAccessPermissions(currentPermissions, nextPermissions) {
  const merged = {
    ...parseTerminalAccessJson(JSON.stringify(currentPermissions || {})),
  };
  const resolvedNextPermissions = parseTerminalAccessJson(JSON.stringify(nextPermissions || {}));
  for (const [permissionKey, enabled] of Object.entries(resolvedNextPermissions)) {
    merged[permissionKey] = Boolean(merged[permissionKey] || enabled);
  }
  return merged;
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
  AppDatabase,
};
