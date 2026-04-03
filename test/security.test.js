const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword, createOpaqueToken, hashToken } = require('../src/security');

test('password hashing and verification works', () => {
  const password = 'secret-123';
  const hash = hashPassword(password);

  assert.equal(verifyPassword(hash, password), true);
  assert.equal(verifyPassword(hash, 'bad-password'), false);
});

test('token hashing is deterministic', () => {
  const token = createOpaqueToken();
  assert.equal(hashToken(token), hashToken(token));
});
