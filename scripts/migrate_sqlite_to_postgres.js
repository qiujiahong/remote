#!/usr/bin/env node

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('pg');

const DEFAULT_SOURCE_PATH = path.join(os.homedir(), '.remote-dev-assistant', 'runtime', 'app.sqlite');

const TABLES = [
  {
    name: 'users',
    columns: [
      'id',
      'username',
      'password_hash',
      'role',
      'permissions_json',
      'must_change_password',
      'role_keys_json',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'roles',
    columns: [
      'key',
      'label',
      'permissions_json',
      'is_system_role',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'auth_sessions',
    columns: [
      'id',
      'user_id',
      'token_hash',
      'created_at',
      'last_seen_at',
      'expires_at',
      'revoked_at',
      'ip_address',
      'user_agent',
    ],
  },
  {
    name: 'terminal_sessions',
    columns: [
      'id',
      'owner_user_id',
      'display_name',
      'status',
      'cwd',
      'shell',
      'runtime_mode',
      'startup_command',
      'external_service_url',
      'proxy_port',
      'proxy_path',
      'platform',
      'tmux_session_name',
      'created_at',
      'last_attached_at',
      'closed_at',
      'exit_reason',
      'active_connection_count',
    ],
  },
  {
    name: 'attach_tokens',
    columns: [
      'id',
      'terminal_session_id',
      'user_id',
      'token_hash',
      'created_at',
      'expires_at',
      'used_at',
    ],
  },
  {
    name: 'terminal_access_grants',
    columns: [
      'terminal_session_id',
      'user_id',
      'permissions_json',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'terminal_role_access_grants',
    columns: [
      'terminal_session_id',
      'role_key',
      'permissions_json',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'terminal_service_proxies',
    columns: [
      'id',
      'terminal_session_id',
      'proxy_path',
      'proxy_port',
      'sort_order',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'system_service_proxies',
    columns: [
      'id',
      'terminal_session_id',
      'proxy_path',
      'target_url',
      'sort_order',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'audit_logs',
    columns: [
      'id',
      'user_id',
      'event_type',
      'target_type',
      'target_id',
      'result',
      'ip_address',
      'user_agent',
      'metadata_json',
      'created_at',
    ],
  },
  {
    name: 'system_settings',
    columns: [
      'key',
      'value',
      'updated_at',
    ],
  },
];

async function main() {
  const config = readConfig();
  const sqlite = openSqlite(config.sourcePath);
  const pg = new Client({
    database: config.database,
    host: config.host,
    password: config.password,
    port: config.port,
    user: config.user,
  });

  console.log(`sqlite source: ${config.sourcePath}`);
  console.log(`postgres target: ${config.host}:${config.port}/${config.database} schema=${config.schema}`);

  await pg.connect();

  try {
    await pg.query('BEGIN');
    await initializeSchema(pg, config.schema);
    await truncateTables(pg, config.schema);

    for (const table of TABLES) {
      const rows = sqlite.prepare(`SELECT ${table.columns.map(quoteSqliteIdentifier).join(', ')} FROM ${quoteSqliteIdentifier(table.name)}`).all();
      await insertRows(pg, config.schema, table.name, table.columns, rows);
      console.log(`migrated ${table.name}: ${rows.length}`);
    }

    await resetSequences(pg, config.schema);
    await pg.query('COMMIT');
    await verifyCounts(pg, sqlite, config.schema);
  } catch (error) {
    await pg.query('ROLLBACK');
    throw error;
  } finally {
    sqlite.close();
    await pg.end();
  }
}

function readConfig() {
  const sourcePath = path.resolve(expandHome(
    process.env.SQLITE_MIGRATION_SOURCE_PATH
      || process.env.RDA_SQLITE_SOURCE_PATH
      || DEFAULT_SOURCE_PATH,
  ));

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`SQLite source not found: ${sourcePath}`);
  }

  const schema = String(process.env.POSTGRES_SCHEMA || 'rda').trim() || 'rda';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    throw new Error(`Invalid POSTGRES_SCHEMA: ${schema}`);
  }

  const port = Number.parseInt(process.env.POSTGRES_PORT || '5432', 10);
  if (!Number.isFinite(port)) {
    throw new Error(`Invalid POSTGRES_PORT: ${process.env.POSTGRES_PORT || ''}`);
  }

  return {
    database: requireEnv('POSTGRES_DB'),
    host: process.env.POSTGRES_HOST || '127.0.0.1',
    password: requireEnv('POSTGRES_PASSWORD'),
    port,
    schema,
    sourcePath,
    user: requireEnv('POSTGRES_USER'),
  };
}

function requireEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function openSqlite(filename) {
  return new DatabaseSync(filename);
}

async function initializeSchema(pg, schema) {
  const s = quotePgIdentifier(schema);
  await pg.query(`
    CREATE SCHEMA IF NOT EXISTS ${s};

    CREATE TABLE IF NOT EXISTS ${s}.users (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      permissions_json TEXT NOT NULL DEFAULT '{}',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      role_keys_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ${s}.roles (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      is_system_role INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ${s}.auth_sessions (
      id TEXT PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES ${s}.users(id),
      token_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      ip_address TEXT,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS ${s}.terminal_sessions (
      id TEXT PRIMARY KEY,
      owner_user_id BIGINT NOT NULL REFERENCES ${s}.users(id),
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
      tmux_session_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_attached_at TEXT,
      closed_at TEXT,
      exit_reason TEXT,
      active_connection_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ${s}.attach_tokens (
      id TEXT PRIMARY KEY,
      terminal_session_id TEXT NOT NULL REFERENCES ${s}.terminal_sessions(id),
      user_id BIGINT NOT NULL REFERENCES ${s}.users(id),
      token_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ${s}.terminal_access_grants (
      terminal_session_id TEXT NOT NULL REFERENCES ${s}.terminal_sessions(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES ${s}.users(id) ON DELETE CASCADE,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (terminal_session_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS ${s}.terminal_role_access_grants (
      terminal_session_id TEXT NOT NULL REFERENCES ${s}.terminal_sessions(id) ON DELETE CASCADE,
      role_key TEXT NOT NULL REFERENCES ${s}.roles(key) ON DELETE CASCADE,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (terminal_session_id, role_key)
    );

    CREATE TABLE IF NOT EXISTS ${s}.terminal_service_proxies (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      terminal_session_id TEXT NOT NULL REFERENCES ${s}.terminal_sessions(id) ON DELETE CASCADE,
      proxy_path TEXT NOT NULL,
      proxy_port INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ${s}.system_service_proxies (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      terminal_session_id TEXT REFERENCES ${s}.terminal_sessions(id) ON DELETE CASCADE,
      proxy_path TEXT NOT NULL,
      target_url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ${s}.audit_logs (
      id TEXT PRIMARY KEY,
      user_id BIGINT REFERENCES ${s}.users(id),
      event_type TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      result TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ${s}.system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_users_username_nocase`)}
      ON ${s}.users (LOWER(username));
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_roles_label_nocase`)}
      ON ${s}.roles (LOWER(label));
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_auth_sessions_token_hash`)}
      ON ${s}.auth_sessions (token_hash);
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_sessions_tmux_name`)}
      ON ${s}.terminal_sessions (tmux_session_name);
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_sessions_proxy_path_nocase`)}
      ON ${s}.terminal_sessions (LOWER(proxy_path))
      WHERE proxy_path IS NOT NULL AND proxy_path <> '';
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_sessions_owner_display_name_nocase`)}
      ON ${s}.terminal_sessions (owner_user_id, LOWER(display_name));
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_attach_tokens_token_hash`)}
      ON ${s}.attach_tokens (token_hash);
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_service_proxies_path_nocase`)}
      ON ${s}.terminal_service_proxies (LOWER(proxy_path));
    CREATE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_service_proxies_session_sort`)}
      ON ${s}.terminal_service_proxies (terminal_session_id, sort_order ASC, id ASC);
    CREATE UNIQUE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_system_service_proxies_path_nocase`)}
      ON ${s}.system_service_proxies (LOWER(proxy_path));
    CREATE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_system_service_proxies_sort`)}
      ON ${s}.system_service_proxies (sort_order ASC, id ASC);
    CREATE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_system_service_proxies_session_sort`)}
      ON ${s}.system_service_proxies (terminal_session_id, sort_order ASC, id ASC);
    CREATE INDEX IF NOT EXISTS ${quotePgIdentifier(`${schema}_terminal_role_access_grants_role`)}
      ON ${s}.terminal_role_access_grants (role_key, updated_at DESC, terminal_session_id ASC);
  `);
}

async function truncateTables(pg, schema) {
  const names = TABLES.map((table) => `${quotePgIdentifier(schema)}.${quotePgIdentifier(table.name)}`);
  await pg.query(`TRUNCATE TABLE ${names.join(', ')} RESTART IDENTITY CASCADE`);
}

async function insertRows(pg, schema, tableName, columns, rows) {
  if (rows.length === 0) {
    return;
  }

  const qualifiedTableName = `${quotePgIdentifier(schema)}.${quotePgIdentifier(tableName)}`;
  const quotedColumns = columns.map(quotePgIdentifier);
  const chunkSize = 200;

  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const values = [];
    const placeholders = chunk.map((row, rowIndex) => {
      const rowPlaceholders = columns.map((column, columnIndex) => {
        values.push(row[column]);
        return `$${rowIndex * columns.length + columnIndex + 1}`;
      });
      return `(${rowPlaceholders.join(', ')})`;
    });

    await pg.query(
      `INSERT INTO ${qualifiedTableName} (${quotedColumns.join(', ')}) VALUES ${placeholders.join(', ')}`,
      values,
    );
  }
}

async function resetSequences(pg, schema) {
  const identityTables = [
    'users',
    'terminal_service_proxies',
    'system_service_proxies',
  ];

  for (const tableName of identityTables) {
    const qualifiedTableName = `${quotePgIdentifier(schema)}.${quotePgIdentifier(tableName)}`;
    await pg.query(`
      SELECT setval(
        pg_get_serial_sequence('${schema}.${tableName}', 'id'),
        COALESCE((SELECT MAX(id) FROM ${qualifiedTableName}), 1),
        (SELECT COUNT(*) > 0 FROM ${qualifiedTableName})
      )
    `);
  }
}

async function verifyCounts(pg, sqlite, schema) {
  console.log('verify row counts:');
  for (const table of TABLES) {
    const sqliteCount = Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM ${quoteSqliteIdentifier(table.name)}`).get().count || 0);
    const { rows } = await pg.query(`SELECT COUNT(*)::bigint AS count FROM ${quotePgIdentifier(schema)}.${quotePgIdentifier(table.name)}`);
    const pgCount = Number(rows[0]?.count || 0);
    if (sqliteCount !== pgCount) {
      throw new Error(`row count mismatch for ${table.name}: sqlite=${sqliteCount} postgres=${pgCount}`);
    }
    console.log(`  ${table.name}: sqlite=${sqliteCount} postgres=${pgCount}`);
  }
}

function quotePgIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function quoteSqliteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function expandHome(value) {
  const raw = String(value || '');
  if (raw === '~') {
    return os.homedir();
  }
  if (raw.startsWith('~/')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
