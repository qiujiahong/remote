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

function generateStrongPassword(length = 18) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()-_=+[]{}';
  const all = `${upper}${lower}${digits}${symbols}`;
  const resolvedLength = Math.max(12, Number.parseInt(length, 10) || 18);
  const required = [
    sampleCharacter(upper),
    sampleCharacter(lower),
    sampleCharacter(digits),
    sampleCharacter(symbols),
  ];

  while (required.length < resolvedLength) {
    required.push(sampleCharacter(all));
  }

  for (let index = required.length - 1; index > 0; index -= 1) {
    const swapIndex = randomBytes(1)[0] % (index + 1);
    const next = required[index];
    required[index] = required[swapIndex];
    required[swapIndex] = next;
  }

  return required.join('');
}

function sampleCharacter(source) {
  const alphabet = String(source || '');
  if (!alphabet) {
    return '';
  }
  return alphabet[randomBytes(1)[0] % alphabet.length];
}

module.exports = {
  createId,
  createOpaqueToken,
  generateStrongPassword,
  hashPassword,
  hashToken,
  verifyPassword,
};
