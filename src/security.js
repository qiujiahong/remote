const { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derivedKey}`;
}

function verifyPassword(storedHash, password) {
  const [algorithm, salt, expectedHex] = String(storedHash || '').split(':');
  if (algorithm !== 'scrypt' || !salt || !expectedHex) {
    return false;
  }

  const actual = Buffer.from(scryptSync(password, salt, 64).toString('hex'), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function createOpaqueToken(byteLength = 32) {
  return randomBytes(byteLength).toString('base64url');
}

function createId() {
  return randomUUID();
}

module.exports = {
  createId,
  createOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
};
