const RESERVED_PROXY_PREFIXES = ['/api', '/favicon.ico', '/healthz', '/ide', '/readyz', '/remote', '/ws'];

function normalizeServiceProxyPath(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const collapsed = normalized.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  if (collapsed === '/' || RESERVED_PROXY_PREFIXES.some((prefix) => collapsed === prefix || collapsed.startsWith(`${prefix}/`))) {
    const error = new Error('代理路径不能占用系统根路径');
    error.statusCode = 400;
    error.code = 'SYSTEM_PROXY_PATH_INVALID';
    throw error;
  }
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(collapsed)) {
    const error = new Error('代理路径只能包含字母、数字、-、_、. 和 /');
    error.statusCode = 400;
    error.code = 'SYSTEM_PROXY_PATH_INVALID';
    throw error;
  }

  return collapsed;
}

function normalizeServiceProxyTargetUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    const invalid = new Error('代理目标地址必须是完整的 http/https URL');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PROXY_TARGET_INVALID';
    throw invalid;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const invalid = new Error('代理目标地址必须使用 http 或 https');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PROXY_TARGET_INVALID';
    throw invalid;
  }

  if (parsed.username || parsed.password) {
    const invalid = new Error('代理目标地址不支持内嵌用户名或密码');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PROXY_TARGET_INVALID';
    throw invalid;
  }

  if (parsed.search || parsed.hash) {
    const invalid = new Error('代理目标地址不能包含查询参数或 hash');
    invalid.statusCode = 400;
    invalid.code = 'SYSTEM_PROXY_TARGET_INVALID';
    throw invalid;
  }

  const normalizedPath = (parsed.pathname || '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  return `${parsed.protocol}//${parsed.host}${normalizedPath}`;
}

function normalizeServiceProxyTargetPort(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    const error = new Error('代理端口必须是 1-65535 的整数');
    error.statusCode = 400;
    error.code = 'SYSTEM_PROXY_TARGET_INVALID';
    throw error;
  }
  return parsed;
}

function buildLoopbackServiceProxyTargetUrl({ proxyPath, proxyPort }) {
  const normalizedPath = normalizeServiceProxyPath(proxyPath);
  const normalizedPort = normalizeServiceProxyTargetPort(proxyPort);
  if (!normalizedPath || normalizedPort === null) {
    return '';
  }
  return `http://127.0.0.1:${normalizedPort}${normalizedPath}`;
}

function normalizeServiceProxies(input) {
  const seenPaths = new Set();
  const normalized = [];

  for (const proxy of Array.isArray(input) ? input : []) {
    const proxyPath = normalizeServiceProxyPath(proxy?.proxyPath);
    const targetUrl = normalizeServiceProxyTargetUrl(proxy?.targetUrl);
    if (!proxyPath && !targetUrl) {
      continue;
    }
    if (!proxyPath || !targetUrl) {
      const error = new Error('每条代理配置都必须同时填写代理路径和代理目标地址');
      error.statusCode = 400;
      error.code = 'SYSTEM_PROXY_CONFIG_INCOMPLETE';
      throw error;
    }
    const key = proxyPath.toLowerCase();
    if (seenPaths.has(key)) {
      const duplicate = new Error('代理路径不能重复');
      duplicate.statusCode = 400;
      duplicate.code = 'SYSTEM_PROXY_PATH_DUPLICATE';
      throw duplicate;
    }
    seenPaths.add(key);
    normalized.push({
      proxyPath,
      targetUrl,
    });
  }

  return normalized;
}

function parseServiceProxyTarget(targetUrl) {
  const parsed = new URL(normalizeServiceProxyTargetUrl(targetUrl));
  return {
    authority: parsed.host,
    host: parsed.hostname,
    pathname: (parsed.pathname || '/').replace(/\/+$/, '') || '/',
    port: Number(parsed.port || defaultPortForProtocol(parsed.protocol)),
    protocol: parsed.protocol,
    targetUrl: parsed.toString().replace(/\/+$/, parsed.pathname === '/' ? '/' : ''),
  };
}

function defaultPortForProtocol(protocol) {
  return protocol === 'https:' ? 443 : 80;
}

module.exports = {
  buildLoopbackServiceProxyTargetUrl,
  normalizeServiceProxyTargetPort,
  normalizeServiceProxies,
  normalizeServiceProxyPath,
  normalizeServiceProxyTargetUrl,
  parseServiceProxyTarget,
};
