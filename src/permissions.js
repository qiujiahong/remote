const PERMISSION_DEFINITIONS = [
  {
    category: 'terminal',
    description: '允许创建新的终端会话',
    key: 'terminal.create',
    label: '创建终端',
  },
  {
    category: 'terminal',
    description: '允许打开、附着和重新连接终端会话',
    key: 'terminal.connect',
    label: '连接终端',
  },
  {
    category: 'terminal',
    description: '允许修改终端名称、工作目录和启动命令',
    key: 'terminal.configure',
    label: '配置终端',
  },
  {
    category: 'terminal',
    description: '允许主动结束终端会话',
    key: 'terminal.close',
    label: '结束终端',
  },
  {
    category: 'terminal',
    description: '允许删除已结束的终端会话记录',
    key: 'terminal.delete',
    label: '删除终端',
  },
  {
    category: 'terminal',
    description: '允许打开和关闭 VS Code 编辑器侧车',
    key: 'terminal.editor',
    label: 'VS Code',
  },
  {
    category: 'files',
    description: '允许查看绑定终端的文件列表',
    key: 'files.view',
    label: '查看文件',
  },
  {
    category: 'files',
    description: '允许向工作目录上传文件',
    key: 'files.upload',
    label: '上传文件',
  },
  {
    category: 'files',
    description: '允许下载工作目录中的文件',
    key: 'files.download',
    label: '下载文件',
  },
  {
    category: 'files',
    description: '允许重命名工作目录中的文件和文件夹',
    key: 'files.rename',
    label: '重命名文件',
  },
  {
    category: 'files',
    description: '允许删除工作目录中的文件和文件夹',
    key: 'files.delete',
    label: '删除文件',
  },
  {
    category: 'system',
    description: '允许新增和编辑用户基础信息',
    key: 'system.manageUsers',
    label: '用户配置',
  },
  {
    category: 'system',
    description: '允许编辑用户权限',
    key: 'system.managePermissions',
    label: '权限配置',
  },
  {
    category: 'system',
    description: '允许查看系统审计日志',
    key: 'system.viewAudit',
    label: '查看审计',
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
  return {
    createdAt: user.createdAt,
    id: user.id,
    mustChangePassword: Boolean(user.mustChangePassword),
    permissions: parsePermissionsJson(user.permissionsJson, user.role),
    role: user.role,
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
  parseTerminalAccessJson,
  sanitizeRoleRecord,
  sanitizeUserRecord,
  stringifyPermissions,
  stringifyTerminalAccessPermissions,
};
