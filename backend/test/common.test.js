const { isBlockedIp, resolveGuarded, SsrfError } = require('../src/common/ssrf-guard');
const { keysetResult, decodeCursor, orderBy, offsetResult } = require('../src/common/pagination');
const { encryptJson, decryptJson, hmacSha256, safeEqual, sha256 } = require('../src/common/crypto');

describe('ssrf guard', () => {
  test.each(['127.0.0.1', '10.1.2.3', '192.168.0.9', '169.254.169.254', '172.20.0.1', '::1', 'fe80::1', '::ffff:127.0.0.1'])('blocks %s', (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });
  test.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows %s', (ip) => {
    expect(isBlockedIp(ip)).toBe(false);
  });
  test('rejects hostnames that resolve to loopback', async () => {
    await expect(resolveGuarded('localhost')).rejects.toBeInstanceOf(SsrfError);
    await expect(resolveGuarded('localhost', { allowPrivate: true })).resolves.not.toHaveLength(0);
  });
});

describe('pagination', () => {
  test('offset result computes pages', () => {
    expect(offsetResult([], { page: 2, pageSize: 10 }, 25).meta.totalPages).toBe(3);
  });
  test('keyset result round-trips its cursor', () => {
    const rows = [1, 2, 3].map((n) => ({ id: n, at: new Date(2026, 0, n) }));
    const res = keysetResult(rows, 2, 'at');
    expect(res.data).toHaveLength(2);
    expect(res.meta.hasMore).toBe(true);
    expect(decodeCursor(res.meta.nextCursor).id).toBe(2);
  });
  test('rejects a malformed cursor', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow();
  });
  test('orderBy only accepts whitelisted fields', () => {
    expect(orderBy('-name', { name: 'm.name' }, 'name')).toBe('ORDER BY m.name DESC');
    expect(() => orderBy('password', { name: 'm.name' }, 'name')).toThrow();
  });
});

describe('crypto', () => {
  test('encrypts and decrypts JSON, with a fresh IV each time', () => {
    const a = encryptJson({ token: 'abc' });
    expect(decryptJson(a)).toEqual({ token: 'abc' });
    expect(encryptJson({ token: 'abc' })).not.toEqual(a);
  });
  test('safeEqual compares signatures', () => {
    const sig = hmacSha256('secret', 'body');
    expect(safeEqual(sig, hmacSha256('secret', 'body'))).toBe(true);
    expect(safeEqual(sig, hmacSha256('other', 'body'))).toBe(false);
    expect(sha256('x')).toHaveLength(64);
  });
});
