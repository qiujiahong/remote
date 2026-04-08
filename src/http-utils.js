const fs = require('node:fs');
const path = require('node:path');
const { createId } = require('./security');

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) {
    return {};
  }

  return header.split(';').reduce((cookies, pair) => {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex === -1) {
      return cookies;
    }

    const key = pair.slice(0, separatorIndex).trim();
    const value = pair.slice(separatorIndex + 1).trim();
    cookies[key] = decodeURIComponent(value);
    return cookies;
  }, {});
}

function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  if (options.path) {
    parts.push(`Path=${options.path}`);
  }
  if (options.httpOnly) {
    parts.push('HttpOnly');
  }
  if (options.sameSite) {
    parts.push(`SameSite=${options.sameSite}`);
  }
  if (options.secure) {
    parts.push('Secure');
  }
  if (options.expires) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }

  return parts.join('; ');
}

function setCookie(res, cookieValue) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieValue);
    return;
  }

  const values = Array.isArray(existing) ? existing.slice() : [existing];
  values.push(cookieValue);
  res.setHeader('Set-Cookie', values);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error('Request body too large');
      error.statusCode = 413;
      throw error;
    }

    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    error.statusCode = 400;
    error.message = 'Invalid JSON body';
    throw error;
  }
}

async function readRequestBody(req, maxBytes = 25 * 1024 * 1024) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error('Request body too large');
      error.statusCode = 413;
      throw error;
    }

    chunks.push(chunk);
  }

  return chunks.length > 0 ? Buffer.concat(chunks) : Buffer.alloc(0);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Length': Buffer.byteLength(body),
    'Content-Type': 'application/json; charset=utf-8',
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Content-Length': Buffer.byteLength(html),
    'Content-Type': 'text/html; charset=utf-8',
    Expires: '0',
    Pragma: 'no-cache',
  });
  res.end(html);
}

function injectHtmlBaseHref(html, basePath) {
  const content = String(html || '');
  const baseHref = joinBasePath(basePath, '/');
  const baseTag = `\n    <base href="${escapeHtmlAttribute(baseHref)}">`;

  if (content.includes('<base ')) {
    return content.replace(/^[ \t]*<base\s[^>]*>\s*\n?/m, `${baseTag}\n`);
  }

  if (/<head\b[^>]*>/i.test(content)) {
    return content.replace(/<head\b[^>]*>/i, (match) => `${match}${baseTag}`);
  }

  if (content.includes('</head>')) {
    return content.replace('</head>', `    <base href="${escapeHtmlAttribute(baseHref)}">\n</head>`);
  }

  return `<base href="${escapeHtmlAttribute(baseHref)}">\n${content}`;
}

function sendNotFound(res) {
  sendJson(res, 404, { error: 'Not Found' });
}

function sendError(res, error) {
  const statusCode = error.statusCode || 500;
  sendJson(res, statusCode, {
    error: error.code || 'INTERNAL_ERROR',
    message: error.publicMessage || error.message || 'Internal server error',
  });
}

function getRequestContext(req) {
  return {
    ipAddress: req.socket.remoteAddress || '',
    userAgent: req.headers['user-agent'] || '',
    requestId: createId(),
  };
}

function serveStaticFile(res, filePath) {
  if (!fs.existsSync(filePath)) {
    return false;
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return false;
  }

  const extension = path.extname(filePath);
  const contentType = MIME_TYPES[extension] || 'application/octet-stream';
  const content = fs.readFileSync(filePath);
  res.writeHead(200, {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Content-Length': content.length,
    'Content-Type': contentType,
    Expires: '0',
    Pragma: 'no-cache',
  });
  res.end(content);
  return true;
}

function normalizeClientPath(urlPath) {
  return urlPath === '/' ? '/index.html' : urlPath;
}

function joinBasePath(basePath, targetPath = '') {
  const normalizedBase = String(basePath || '').replace(/\/+$/, '');
  const normalizedTarget = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  return normalizedBase ? `${normalizedBase}${normalizedTarget}` : normalizedTarget;
}

function escapeHtmlAttribute(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function stripBasePath(pathname, basePath) {
  const normalizedBase = String(basePath || '').replace(/\/+$/, '');
  if (!normalizedBase) {
    return pathname;
  }

  if (pathname === normalizedBase) {
    return '/';
  }

  if (pathname.startsWith(`${normalizedBase}/`)) {
    return pathname.slice(normalizedBase.length) || '/';
  }

  return null;
}

function matchesBasePathRoute(pathname, basePath, targetPath) {
  return stripBasePath(pathname, basePath) === targetPath;
}

function collapseProxyBasePath(pathname, proxyPath, basePath) {
  const normalizedPath = String(pathname || '');
  const normalizedProxy = String(proxyPath || '').replace(/\/+$/, '');
  const normalizedBase = String(basePath || '').replace(/\/+$/, '');
  if (!normalizedPath.startsWith('/') || !normalizedProxy || !normalizedBase) {
    return null;
  }

  const prefixedBasePath = `${normalizedProxy}${normalizedBase}`;
  if (normalizedPath === prefixedBasePath) {
    return normalizedBase;
  }
  if (normalizedPath.startsWith(`${prefixedBasePath}/`)) {
    return normalizedPath.slice(normalizedProxy.length) || '/';
  }
  return null;
}

module.exports = {
  collapseProxyBasePath,
  getRequestContext,
  injectHtmlBaseHref,
  joinBasePath,
  matchesBasePathRoute,
  normalizeClientPath,
  parseCookies,
  readRequestBody,
  readJsonBody,
  sendError,
  sendHtml,
  sendJson,
  sendNotFound,
  serializeCookie,
  serveStaticFile,
  stripBasePath,
  setCookie,
};
