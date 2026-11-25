const argon2 = require('argon2');
const { z } = require('zod');

const COMMON = new Set(['password123', 'password1234', 'qwerty12345', '1234567890', 'letmein1234', 'admin12345', 'welcome1234']);

const passwordSchema = z.string().min(10, 'Use at least 10 characters').max(128)
  .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), 'Use upper case, lower case and a digit')
  .refine((v) => !COMMON.has(v.toLowerCase()), 'This password is too common');

const hashPassword = (plain) => argon2.hash(plain, { type: argon2.argon2id });
const verifyPassword = (hash, plain) => (hash ? argon2.verify(hash, plain).catch(() => false) : false);

module.exports = { passwordSchema, hashPassword, verifyPassword };
