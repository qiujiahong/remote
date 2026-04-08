const PERMISSION_DEFINITIONS = [
  {
    category: 'menu',
    description: '允许查看终端会话工作台和会话列表',
    group: 'menu',
    key: 'workspace.sessions.view',
    label: '终端会话',
  },
  {
    category: 'menu-action',
    description: '允许新建终端会话',
    group: 'menu-action',
    key: 'terminal.create',
    label: '终端会话 · 新增',
  },
  {
    category: 'menu',
    description: '允许查看系统介绍页面',
    group: 'menu',
    key: 'system.overview.view',
    label: '系统介绍',
  },
  {
    category: 'menu',
    description: '允许查看系统配置页面',
    group: 'menu',
    key: 'system.settings.view',
    label: '系统配置',
  },
  {
    category: 'menu',
    description: '允许查看“我的信息”页面',
    group: 'menu',
    key: 'profile.view',
    label: '我的信息',
  },
  {
    category: 'menu-action',
    description: '允许修改自己的用户名和密码',
    group: 'menu-action',
    key: 'profile.edit',
    label: '我的信息 · 修改',
  },
  {
    category: 'menu',
    description: '允许查看用户管理页面',
    group: 'menu',
    key: 'users.view',
    label: '用户管理',
  },
  {
    category: 'menu-action',
    description: '允许修改和删除普通用户',
    group: 'menu-action',
    key: 'users.edit',
    label: '用户管理 · 修改',
  },
  {
    category: 'menu-action',
    description: '允许新增普通用户',
    group: 'menu-action',
    key: 'users.create',
    label: '用户管理 · 新增',
  },
  {
    category: 'menu',
    description: '允许查看角色管理页面',
    group: 'menu',
    key: 'roles.view',
    label: '角色管理',
  },
  {
    category: 'menu-action',
    description: '允许修改和删除角色及其成员',
    group: 'menu-action',
    key: 'roles.edit',
    label: '角色管理 · 修改',
  },
  {
    category: 'menu-action',
    description: '允许新增角色',
    group: 'menu-action',
    key: 'roles.create',
    label: '角色管理 · 新增',
  },
  {
    category: 'menu',
    description: '允许查看权限管理页面',
    group: 'menu',
    key: 'permissions.view',
    label: '权限管理',
  },
  {
    category: 'menu-action',
    description: '允许修改角色权限和终端会话 ACL',
    group: 'menu-action',
    key: 'permissions.edit',
    label: '权限管理 · 修改',
  },
  {
    category: 'menu',
    description: '允许查看审计日志页面',
    group: 'menu',
    key: 'audit.view',
    label: '审计日志',
  },
];

const TERMINAL_ACCESS_DEFINITIONS = [
  {
    category: 'terminal',
    description: '允许连接和使用该终端的终端模式',
    group: 'terminal',
    key: 'terminal.connect',
    label: '终端',
  },
  {
    category: 'terminal',
    description: '允许修改该终端的名称、工作目录和启动命令',
    group: 'terminal',
    key: 'terminal.configure',
    label: '配置',
  },
  {
    category: 'terminal',
    description: '允许重开或结束该终端',
    group: 'terminal',
    key: 'terminal.lifecycle',
    label: '重开 / 结束',
  },
  {
    category: 'terminal',
    description: '允许删除该终端',
    group: 'terminal',
    key: 'terminal.delete',
    label: '删除',
  },
  {
    category: 'terminal',
    description: '允许为该终端打开 VS Code',
    group: 'terminal',
    key: 'terminal.editor',
    label: 'VS Code',
  },
  {
    category: 'files',
    description: '允许为该终端打开文件模式',
    group: 'files',
    key: 'files.view',
    label: '文件模式',
  },
  {
    category: 'files',
    description: '允许向该终端工作目录上传文件',
    group: 'files',
    key: 'files.upload',
    label: '上传文件',
  },
  {
    category: 'files',
    description: '允许从该终端工作目录下载文件',
    group: 'files',
    key: 'files.download',
    label: '下载文件',
  },
  {
    category: 'files',
    description: '允许重命名该终端工作目录中的文件和目录',
    group: 'files',
    key: 'files.rename',
    label: '重命名文件',
  },
  {
    category: 'files',
    description: '允许删除该终端工作目录中的文件和目录',
    group: 'files',
    key: 'files.delete',
    label: '删除文件',
  },
];

const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((item) => item.key);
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
    'audit.view': false,
    'permissions.edit': false,
    'permissions.view': false,
    'profile.edit': true,
    'profile.view': true,
    'roles.create': false,
    'roles.edit': false,
    'roles.view': false,
    'system.overview.view': true,
    'system.settings.view': false,
    'terminal.create': true,
    'users.create': false,
    'users.edit': false,
    'users.view': false,
    'workspace.sessions.view': true,
  };
}

function normalizePermissions(input, role = 'member') {
  if (role === 'admin') {
    return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, true]));
  }

  const defaults = defaultPermissionsForRole(role);
  const source = applyLegacyPermissionAliases((input && typeof input === 'object') ? input : {});
  const normalized = {};

  for (const key of PERMISSION_KEYS) {
    normalized[key] = source[key] === undefined ? Boolean(defaults[key]) : Boolean(source[key]);
  }

  return normalized;
}

function applyLegacyPermissionAliases(input) {
  const source = { ...(input && typeof input === 'object' ? input : {}) };
  if (source['system.manageUsers'] !== undefined) {
    const enabled = Boolean(source['system.manageUsers']);
    if (source['users.view'] === undefined) {
      source['users.view'] = enabled;
    }
    if (source['users.edit'] === undefined) {
      source['users.edit'] = enabled;
    }
    if (source['users.create'] === undefined) {
      source['users.create'] = enabled;
    }
  }
  if (source['system.managePermissions'] !== undefined) {
    const enabled = Boolean(source['system.managePermissions']);
    if (source['roles.view'] === undefined) {
      source['roles.view'] = enabled;
    }
    if (source['roles.edit'] === undefined) {
      source['roles.edit'] = enabled;
    }
    if (source['roles.create'] === undefined) {
      source['roles.create'] = enabled;
    }
    if (source['permissions.view'] === undefined) {
      source['permissions.view'] = enabled;
    }
    if (source['permissions.edit'] === undefined) {
      source['permissions.edit'] = enabled;
    }
  }
  if (source['system.viewAudit'] !== undefined && source['audit.view'] === undefined) {
    source['audit.view'] = Boolean(source['system.viewAudit']);
  }
  return source;
}

function defaultTerminalAccessPermissions() {
  return Object.fromEntries(TERMINAL_ACCESS_KEYS.map((key) => [key, false]));
}

function fullTerminalAccessPermissions() {
  return Object.fromEntries(TERMINAL_ACCESS_KEYS.map((key) => [key, true]));
}

function normalizeTerminalAccessPermissions(input) {
  const defaults = defaultTerminalAccessPermissions();
  const source = applyLegacyTerminalAccessAliases((input && typeof input === 'object') ? input : {});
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

function applyLegacyTerminalAccessAliases(input) {
  const source = { ...(input && typeof input === 'object' ? input : {}) };
  const lifecycleValues = [source['terminal.lifecycle'], source['terminal.restart'], source['terminal.close']];
  if (lifecycleValues.some((value) => value !== undefined)) {
    source['terminal.lifecycle'] = lifecycleValues.some(Boolean);
  }
  return source;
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
