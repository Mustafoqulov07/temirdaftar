import type { Request, Response } from 'express';
import { REFRESH_TOKEN_TTL_MS } from './refresh-token.util';

const ACCESS_TOKEN_MAX_AGE_MS = 60 * 60 * 1000; // 1 hour

export function getBaseCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const base = getBaseCookieOptions();
  res.cookie('accessToken', accessToken, {
    ...base,
    maxAge: ACCESS_TOKEN_MAX_AGE_MS,
  });
  res.cookie('refreshToken', refreshToken, {
    ...base,
    maxAge: REFRESH_TOKEN_TTL_MS,
  });
}

export function clearAuthCookies(res: Response): void {
  const base = getBaseCookieOptions();
  res.clearCookie('accessToken', base);
  res.clearCookie('refreshToken', base);
}

export function isMobileClient(req: Request): boolean {
  const raw = req.headers['x-client-platform'];
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'mobile';
}

/**
 * Native Expo clients cannot use the httpOnly cookie jar from the web flow.
 * They read the rotated refresh token from this response header. The header is
 * never exposed through CORS `exposedHeaders`, so web JavaScript cannot read it.
 */
export function setMobileRefreshTokenHeader(
  req: Request,
  res: Response,
  refreshToken: string,
): void {
  if (isMobileClient(req)) {
    res.setHeader('X-Refresh-Token', refreshToken);
  }
}
