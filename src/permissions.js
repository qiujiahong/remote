const PERMISSION_DEFINITIONS = [
  {
    category: 'terminal',
    description: '允许创建新的终端会话',
    group: 'terminal',
    key: 'terminal.create',
    label: '创建终端',
  },
  {
    category: 'terminal',
    description: '允许打开、附着和重新连接终端会话',
    group: 'terminal',
    key: 'terminal.connect',
    label: '连接终端',
  },
  {
    category: 'terminal',
    description: '允许修改终端名称、工作目录和启动命令',
    group: 'terminal',
    key: 'terminal.configure',
    label: '配置终端',
  },
  {
    category: 'terminal',
    description: '允许主动结束终端会话',
    group: 'terminal',
    key: 'terminal.close',
    label: '结束终端',
  },
  {
    category: 'terminal',
    description: '允许删除已结束的终端会话记录',
    group: 'terminal',
    key: 'terminal.delete',
    label: '删除终端',
  },
  {
    category: 'terminal',
    description: '允许打开和关闭 VS Code 编辑器侧车',
    group: 'menu',
    key: 'terminal.editor',
    label: 'VS Code 打开',
  },
  {
    category: 'files',
    description: '允许查看绑定终端的文件列表',
    group: 'menu',
    key: 'files.view',
    label: '文件模式',
  },
  {
    category: 'files',
    description: '允许向工作目录上传文件',
    group: 'menu',
    key: 'files.upload',
    label: '上传文件',
  },
  {
    category: 'files',
    description: '允许下载工作目录中的文件',
    group: 'menu',
    key: 'files.download',
    label: '下载文件',
  },
  {
    category: 'files',
    description: '允许重命名工作目录中的文件和文件夹',
    group: 'menu',
    key: 'files.rename',
    label: '重命名文件',
  },
  {
    category: 'files',
    description: '允许删除工作目录中的文件和文件夹',
    group: 'menu',
    key: 'files.delete',
    label: '删除文件',
  },
  {
    category: 'system',
    description: '允许新增和编辑用户基础信息',
    group: 'manage',
    key: 'system.manageUsers',
    label: '用户管理',
  },
  {
    category: 'system',
    description: '允许编辑角色成员和角色权限',
    group: 'manage',
    key: 'system.managePermissions',
    label: '角色与权限管理',
  },
  {
    category: 'system',
    description: '允许查看系统审计日志',
    group: 'menu',
    key: 'system.viewAudit',
    label: '审计日志',
  },
];

const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((item) => item.key);
const TERMINAL_ACCESS_DEFINITIONS = PERMISSION_DEFINITIONS
  .filter((item) => ['terminal', 'files'].includes(item.category) && item.key !== 'terminal.create');
const TERMINAL_ACCESS_KEYS = TERMINAL_ACCESS_DEFINITIONS.map((item) => item.key);
const BUILTIN_ROLES = [
  {
    immutable: true,
    key: 'admin',
    label: '管理员',
    systemRole: true,
  },
  {
    immutable: false,
    key: 'member',
    label: '成员',
    systemRole: true,
  },
];

function defaultPermissionsForRole(role) {
  if (role === 'admin') {
    return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, true]));
  }

  return {
    'files.delete': false,
    'files.download': true,
    'files.rename': true,
    'files.upload': true,
    'files.view': true,
    'system.viewAudit': false,
    'system.managePermissions': false,
    'system.manageUsers': false,
    'terminal.close': true,
    'terminal.configure': true,
    'terminal.connect': true,
    'terminal.create': true,
    'terminal.delete': true,
    'terminal.editor': true,
  };
}

function normalizePermissions(input, role = 'member') {
  if (role === 'admin') {
    return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, true]));
  }

  const defaults = defaultPermissionsForRole(role);
  const source = (input && typeof input === 'object') ? input : {};
  const normalized = {};

  for (const key of PERMISSION_KEYS) {
    normalized[key] = source[key] === undefined ? Boolean(defaults[key]) : Boolean(source[key]);
  }

  return normalized;
}

function defaultTerminalAccessPermissions() {
  return Object.fromEntries(TERMINAL_ACCESS_KEYS.map((key) => [key, false]));
}

function fullTerminalAccessPermissions() {
  return Object.fromEntries(TERMINAL_ACCESS_KEYS.map((key) => [key, true]));
}

function normalizeTerminalAccessPermissions(input) {
  const defaults = defaultTerminalAccessPermissions();
  const source = (input && typeof input === 'object') ? input : {};
  const normalized = {};

  for (const key of TERMINAL_ACCESS_KEYS) {
    normalized[key] = source[key] === undefined ? Boolean(defaults[key]) : Boolean(source[key]);
  }

  return normalized;
}

function parsePermissionsJson(rawValue, role = 'member') {
  if (!rawValue) {
    return defaultPermissionsForRole(role);
  }

  try {
    return normalizePermissions(JSON.parse(rawValue), role);
  } catch (error) {
    return defaultPermissionsForRole(role);
  }
}

function normalizeRoleKeys(input, fallbackRole = 'member') {
  const values = Array.isArray(input) ? input : [input];
  const normalized = [];
  const seen = new Set();
  for (const value of values) {
    const roleKey = String(value || '').trim().toLowerCase();
    if (!roleKey) {
      continue;
    }
    if (!/^[a-z][a-z0-9_-]{1,31}$/.test(roleKey)) {
      continue;
    }
    if (seen.has(roleKey)) {
      continue;
    }
    seen.add(roleKey);
    normalized.push(roleKey);
  }
  if (normalized.length === 0) {
    return [String(fallbackRole || 'member').trim().toLowerCase()];
  }
  if (normalized.includes('admin')) {
    return ['admin', ...normalized.filter((roleKey) => roleKey !== 'admin')];
  }
  return normalized;
}

function parseRoleKeysJson(rawValue, fallbackRole = 'member') {
  if (!rawValue) {
    return normalizeRoleKeys([fallbackRole], fallbackRole);
  }
  try {
    return normalizeRoleKeys(JSON.parse(rawValue), fallbackRole);
  } catch (error) {
    return normalizeRoleKeys([fallbackRole], fallbackRole);
  }
}

function stringifyRoleKeys(roleKeys, fallbackRole = 'member') {
  return JSON.stringify(normalizeRoleKeys(roleKeys, fallbackRole));
}

function pickPrimaryRole(roleKeys) {
  const normalized = normalizeRoleKeys(roleKeys, 'member');
  if (normalized.includes('admin')) {
    return 'admin';
  }
  return normalized.find((roleKey) => roleKey !== 'member') || normalized[0] || 'member';
}

function parseTerminalAccessJson(rawValue) {
  if (!rawValue) {
    return defaultTerminalAccessPermissions();
  }

  try {
    return normalizeTerminalAccessPermissions(JSON.parse(rawValue));
  } catch (error) {
    return defaultTerminalAccessPermissions();
  }
}

function stringifyPermissions(permissions, role = 'member') {
  return JSON.stringify(normalizePermissions(permissions, role));
}

function stringifyTerminalAccessPermissions(permissions) {
  return JSON.stringify(normalizeTerminalAccessPermissions(permissions));
}

function sanitizeRoleRecord(role) {
  const key = String(role?.key || '').trim().toLowerCase();
  const builtin = BUILTIN_ROLES.find((item) => item.key === key);
  return {
    assignedUserCount: Number(role?.assignedUserCount || 0),
    createdAt: role?.createdAt || '',
    immutable: Boolean(builtin?.immutable ?? role?.immutable ?? role?.systemRole),
    key,
    label: String(role?.label || builtin?.label || key || 'role').trim() || 'role',
    permissions: parsePermissionsJson(role?.permissionsJson, key || 'member'),
    systemRole: Boolean(builtin?.systemRole ?? role?.systemRole),
    updatedAt: role?.updatedAt || '',
  };
}

function sanitizeUserRecord(user) {
  const roles = parseRoleKeysJson(user.roleKeysJson, user.role || 'member');
  const primaryRole = pickPrimaryRole(roles);
  return {
    createdAt: user.createdAt,
    id: user.id,
    mustChangePassword: Boolean(user.mustChangePassword),
    permissions: parsePermissionsJson(user.permissionsJson, primaryRole),
    role: primaryRole,
    roles,
    updatedAt: user.updatedAt,
    username: user.username,
  };
}

function hasPermission(user, permissionKey) {
  if (!permissionKey) {
    return true;
  }

  const permissions = normalizePermissions(user?.permissions, user?.role || 'member');
  return Boolean(permissions[permissionKey]);
}

function getPermissionCatalog() {
  return PERMISSION_DEFINITIONS.map((definition) => ({ ...definition }));
}

function getTerminalAccessCatalog() {
  return TERMINAL_ACCESS_DEFINITIONS.map((definition) => ({ ...definition }));
}

module.exports = {
  BUILTIN_ROLES,
  TERMINAL_ACCESS_DEFINITIONS,
  TERMINAL_ACCESS_KEYS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  defaultPermissionsForRole,
  defaultTerminalAccessPermissions,
  fullTerminalAccessPermissions,
  getPermissionCatalog,
  getTerminalAccessCatalog,
  hasPermission,
  normalizePermissions,
  normalizeTerminalAccessPermissions,
  parsePermissionsJson,
  parseRoleKeysJson,
  parseTerminalAccessJson,
  pickPrimaryRole,
  sanitizeRoleRecord,
  sanitizeUserRecord,
  stringifyPermissions,
  stringifyRoleKeys,
  stringifyTerminalAccessPermissions,
  normalizeRoleKeys,
};
