const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function resolveProjectEnvFile(rootDir) {
  const explicitEnvFile = String(process.env.RDA_ENV_FILE || '').trim();
  if (explicitEnvFile) {
    return path.isAbsolute(explicitEnvFile)
      ? explicitEnvFile
      : path.resolve(rootDir, explicitEnvFile);
  }

  const envName = normalizeEnvName(process.env.RDA_ENV_NAME || process.env.NODE_ENV || 'dev');
  const candidates = [
    path.join(rootDir, `.env.${envName}`),
  ];

  if (envName !== 'prd') {
    candidates.push(path.join(rootDir, '.env.dev'));
  }

  if (envName === 'prd') {
    candidates.push(path.join(rootDir, '.env.production'));
  } else {
    candidates.push(path.join(rootDir, '.env.development'));
  }

  candidates.push(path.join(rootDir, '.env'));
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function loadProjectEnv(rootDir) {
  const envFile = resolveProjectEnvFile(rootDir);
  if (!envFile || !fs.existsSync(envFile)) {
    return;
  }

  const content = fs.readFileSync(envFile, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const separatorIndex = normalized.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const key = normalized.slice(0, separatorIndex).trim();
    const rawValue = normalized.slice(separatorIndex + 1).trim();
    if (!key) {
      continue;
    }

    process.env[key] = parseEnvValue(rawValue);
  }
}

function parseEnvValue(value) {
  if (!value) {
    return '';
  }

  const firstChar = value[0];
  const lastChar = value[value.length - 1];
  if ((firstChar === '"' && lastChar === '"') || (firstChar === '\'' && lastChar === '\'')) {
    return value.slice(1, -1);
  }

  return value;
}

function maskSecret(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  return '*'.repeat(Math.max(8, Math.min(raw.length, 16)));
}

function buildDatabaseConfigView(config) {
  return {
    host: config.postgresHost,
    port: config.postgresPort,
    user: config.postgresUser,
    passwordMasked: maskSecret(config.postgresPassword),
    database: config.postgresDatabase,
  };
}

function readBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function readNumber(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeEnvName(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) {
    return 'dev';
  }

  if (raw === 'production' || raw === 'prod' || raw === 'prd') {
    return 'prd';
  }

  if (raw === 'development' || raw === 'develop' || raw === 'dev') {
    return 'dev';
  }

  return raw;
}

function createConfig() {
  const rootDir = process.cwd();
  loadProjectEnv(rootDir);
  const runtimeDir = path.resolve(process.env.RDA_RUNTIME_DIR || path.join(rootDir, '.runtime'));
  const publicDir = path.join(rootDir, 'public');
  const cookieName = process.env.RDA_COOKIE_NAME || 'rda_session';
  const isProduction = process.env.NODE_ENV === 'production';

  const config = {
    rootDir,
    publicDir,
    runtimeDir,
    dataDir: runtimeDir,
    databasePath: path.resolve(process.env.RDA_DATABASE_PATH || path.join(runtimeDir, 'app.sqlite')),
    postgresDatabase: process.env.POSTGRES_DB || 'remote',
    postgresHost: process.env.POSTGRES_HOST || '127.0.0.1',
    postgresPassword: process.env.POSTGRES_PASSWORD || '',
    postgresPort: readNumber(process.env.POSTGRES_PORT, 5432),
    postgresSourceDatabase: process.env.POSTGRES_SOURCE_DB || '',
    postgresUser: process.env.POSTGRES_USER || '',
    postgresVolumePath: process.env.POSTGRES_VOLUME_PATH || '',
    tmuxBinary: resolveCommandPath(process.env.RDA_TMUX_BINARY || 'tmux'),
    tmuxSocketPath: path.resolve(process.env.RDA_TMUX_SOCKET_PATH || path.join(runtimeDir, 'tmux.sock')),
    host: process.env.HOST || process.env.RDA_HOST || '127.0.0.1',
    port: readNumber(process.env.PORT || process.env.RDA_PORT, 3000),
    basePath: normalizeBasePath(process.env.RDA_BASE_PATH || '/remote'),
    cookieName,
    sessionTtlMs: readNumber(process.env.RDA_SESSION_TTL_MS, 24 * 60 * 60 * 1000),
    attachTokenTtlMs: readNumber(process.env.RDA_ATTACH_TOKEN_TTL_MS, 60 * 1000),
    maxTerminalSessionsPerUser: readNumber(process.env.RDA_MAX_TERMINALS_PER_USER, 10),
    defaultShell: process.env.RDA_DEFAULT_SHELL || process.env.SHELL || '/bin/zsh',
    terminalLocale: process.env.RDA_TERMINAL_LOCALE || process.env.LC_CTYPE || process.env.LANG || 'en_US.UTF-8',
    systemWorkdirRoot: path.resolve(process.env.RDA_SYSTEM_WORKDIR_ROOT || process.env.RDA_DEFAULT_WORKDIR || '/Users/jgdt/Desktop/codes/' || os.homedir() || process.env.HOME || rootDir),
    defaultWorkdir: path.resolve(process.env.RDA_SYSTEM_WORKDIR_ROOT || process.env.RDA_DEFAULT_WORKDIR || '/Users/jgdt/Desktop/codes/' || os.homedir() || process.env.HOME || rootDir),
    publicUrlPrefix: process.env.RDA_PUBLIC_URL_PREFIX || '',
    codeServerBinary: resolveCommandPath(process.env.RDA_CODE_SERVER_BINARY || 'code-server'),
    codeServerBindHost: process.env.RDA_CODE_SERVER_BIND_HOST || '127.0.0.1',
    codeServerBasePort: readNumber(process.env.RDA_CODE_SERVER_BASE_PORT, 13337),
    codeServerPublicHost: process.env.RDA_CODE_SERVER_PUBLIC_HOST || '',
    workspaceSandboxBinary: resolveCommandPath(process.env.RDA_WORKSPACE_SANDBOX_BINARY || 'sandbox-exec'),
    workspaceSandboxEnabled: readBoolean(process.env.RDA_WORKSPACE_SANDBOX_ENABLED, process.platform === 'darwin'),
    adminUsername: process.env.RDA_ADMIN_USERNAME || 'admin',
    adminPassword: process.env.RDA_ADMIN_PASSWORD || 'changeme123!',
    secureCookies: readBoolean(process.env.RDA_SECURE_COOKIES, isProduction),
    logLevel: process.env.RDA_LOG_LEVEL || 'info',
  };

  fs.mkdirSync(config.runtimeDir, { recursive: true });
  return config;
}

function normalizeBasePath(value) {
  const raw = String(value || '').trim();
  if (!raw || raw === '/') {
    return '';
  }

  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeadingSlash.replace(/\/+$/, '');
}

function resolveCommandPath(command) {
  if (!command) {
    return command;
  }

  if (path.isAbsolute(command) && fs.existsSync(command)) {
    return command;
  }

  const lookup = spawnSync('which', [command], { encoding: 'utf8' });
  if (lookup.status === 0) {
    return lookup.stdout.trim() || command;
  }

  return command;
}

module.exports = {
  buildDatabaseConfigView,
  createConfig,
  loadProjectEnv,
  maskSecret,
};
