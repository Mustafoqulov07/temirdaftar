import { createHash } from 'crypto';

export function getRefreshSecret(
  env: NodeJS.ProcessEnv = process.env,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string {
  const refreshSecret = env.JWT_REFRESH_SECRET?.trim();
  if (refreshSecret) return refreshSecret;

  if (nodeEnv !== 'production') {
    const jwtSecret = env.JWT_SECRET?.trim();
    if (jwtSecret) return jwtSecret;
    console.warn('JWT refresh secret not set; using insecure development fallback.');
    return 'qarzdor-refresh-secret-123';
  }

  throw new Error('JWT_REFRESH_SECRET is required in production');
}

export const REFRESH_TOKEN_TTL_DAYS = 30;
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Refresh tokens are never stored in plaintext. Only this SHA-256 hash is stored. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
}

/**
 * Legacy (pre-session-table) refresh tokens have no DB row. They are rejected
 * after a password change/reset by comparing their issued-at time with the
 * user's revocation timestamp.
 */
export function isLegacyTokenRevoked(iat: unknown, revokedAt: Date | null | undefined): boolean {
  if (!revokedAt) return false;
  if (typeof iat !== 'number' || !Number.isFinite(iat)) return true;
  return iat <= Math.floor(revokedAt.getTime() / 1000);
}
