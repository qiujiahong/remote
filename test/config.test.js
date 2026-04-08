const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { buildDatabaseConfigView, createConfig, maskSecret } = require('../src/config');

test('createConfig loads project .env.dev and overrides conflicting global env vars', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-config-'));
  const originalCwd = process.cwd();
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    RDA_RUNTIME_DIR: process.env.RDA_RUNTIME_DIR,
    RDA_DATABASE_PATH: process.env.RDA_DATABASE_PATH,
  };

  fs.writeFileSync(path.join(tempRoot, '.env.dev'), [
    'export RDA_RUNTIME_DIR="./.runtime-dev-from-env"',
    'export RDA_DATABASE_PATH="./.runtime-dev-from-env/project.sqlite"',
  ].join('\n'));

  process.env.NODE_ENV = 'development';
  process.env.RDA_RUNTIME_DIR = '/tmp/should-not-win';
  process.env.RDA_DATABASE_PATH = '/tmp/should-not-win.sqlite';
  process.chdir(tempRoot);

  try {
    const config = createConfig();
    assert.equal(config.runtimeDir, path.join(tempRoot, '.runtime-dev-from-env'));
    assert.equal(config.databasePath, path.join(tempRoot, '.runtime-dev-from-env', 'project.sqlite'));
  } finally {
    process.chdir(originalCwd);

    if (originalEnv.NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalEnv.NODE_ENV;
    }

    if (originalEnv.RDA_RUNTIME_DIR === undefined) {
      delete process.env.RDA_RUNTIME_DIR;
    } else {
      process.env.RDA_RUNTIME_DIR = originalEnv.RDA_RUNTIME_DIR;
    }

    if (originalEnv.RDA_DATABASE_PATH === undefined) {
      delete process.env.RDA_DATABASE_PATH;
    } else {
      process.env.RDA_DATABASE_PATH = originalEnv.RDA_DATABASE_PATH;
    }

    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('createConfig loads prd env file when NODE_ENV=production', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-config-prod-'));
  const originalCwd = process.cwd();
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    POSTGRES_DB: process.env.POSTGRES_DB,
  };

  fs.writeFileSync(path.join(tempRoot, '.env.prd'), 'export POSTGRES_DB="remote"\n');
  fs.writeFileSync(path.join(tempRoot, '.env.dev'), 'export POSTGRES_DB="remote_dev"\n');

  process.env.NODE_ENV = 'production';
  process.env.POSTGRES_DB = 'should-not-win';
  process.chdir(tempRoot);

  try {
    const config = createConfig();
    assert.equal(config.postgresDatabase, 'remote');
  } finally {
    process.chdir(originalCwd);

    if (originalEnv.NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalEnv.NODE_ENV;
    }

    if (originalEnv.POSTGRES_DB === undefined) {
      delete process.env.POSTGRES_DB;
    } else {
      process.env.POSTGRES_DB = originalEnv.POSTGRES_DB;
    }

    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('maskSecret returns stars for non-empty passwords', () => {
  assert.equal(maskSecret('secret123'), '*********');
  assert.equal(maskSecret(''), '');
});

test('buildDatabaseConfigView exposes readonly database settings with masked password', () => {
  const view = buildDatabaseConfigView({
    postgresDatabase: 'remote',
    postgresHost: '127.0.0.1',
    postgresPassword: 'db_u_nick_password123',
    postgresPort: 5432,
    postgresUser: 'db_u_nick',
  });

  assert.deepEqual(view, {
    host: '127.0.0.1',
    port: 5432,
    user: 'db_u_nick',
    passwordMasked: '****************',
    database: 'remote',
  });
});
