function normalizeExternalServiceUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    const invalid = new Error('外网服务地址必须是完整的 http(s) URL');
    invalid.statusCode = 400;
    invalid.code = 'EXTERNAL_SERVICE_URL_INVALID';
    throw invalid;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const invalid = new Error('外网服务地址必须使用 http 或 https 协议');
    invalid.statusCode = 400;
    invalid.code = 'EXTERNAL_SERVICE_URL_INVALID';
    throw invalid;
  }

  return parsed.toString();
}

module.exports = {
  normalizeExternalServiceUrl,
};
