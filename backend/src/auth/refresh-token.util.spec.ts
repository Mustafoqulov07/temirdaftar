import { describe, expect, it } from '@jest/globals';
import {
  REFRESH_TOKEN_TTL_DAYS,
  getRefreshSecret,
  hashRefreshToken,
  isLegacyTokenRevoked,
  refreshTokenExpiry,
} from './refresh-token.util';

describe('refresh-token.util', () => {
  it('hashes refresh tokens with SHA-256 and never returns the raw token', () => {
    const token = 'header.payload.signature';
    const hash = hashRefreshToken(token);

    expect(hash).toHaveLength(64);
    expect(hash).not.toBe(token);
    expect(hash).not.toContain(token);
    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).not.toBe(hashRefreshToken('another.token.value'));
  });

  it('sets refresh token expiry to 30 days from now', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const expiry = refreshTokenExpiry(now);

    expect(REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(expiry.getTime() - now.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('rejects legacy tokens issued at or before a password-change revocation time', () => {
    const revokedAt = new Date('2026-01-01T12:00:00.000Z');
    const revokedSeconds = Math.floor(revokedAt.getTime() / 1000);

    expect(isLegacyTokenRevoked(revokedSeconds - 10, revokedAt)).toBe(true);
    expect(isLegacyTokenRevoked(revokedSeconds, revokedAt)).toBe(true);
    expect(isLegacyTokenRevoked(revokedSeconds + 1, revokedAt)).toBe(false);
    expect(isLegacyTokenRevoked(revokedSeconds - 10, null)).toBe(false);
    expect(isLegacyTokenRevoked(undefined, revokedAt)).toBe(true);
  });

  it('requires a dedicated refresh secret in production', () => {
    expect(() => getRefreshSecret({}, 'production')).toThrow(
      'JWT_REFRESH_SECRET is required in production',
    );
  });

  it('allows the JWT secret fallback outside production', () => {
    expect(getRefreshSecret({ JWT_SECRET: 'fallback-secret' }, 'development')).toBe(
      'fallback-secret',
    );
  });
});
