import { JwtSignOptions } from '@nestjs/jwt';

// The @nestjs/jwt JwtSignOptions type extends jsonwebtoken.SignOptions, but
// under some pnpm + TypeScript 5.x resolutions the inherited properties
// (expiresIn, notBefore, audience, subject, issuer, jwtid, mutatePayload,
// noTimestamp) are not visible to the compiler in this workspace. Declare
// them explicitly here so tsc --noEmit passes and the application code can
// keep using the options it already passes at runtime.
declare module '@nestjs/jwt' {
  interface JwtSignOptions {
    expiresIn?: string | number;
    notBefore?: string | number;
    audience?: string | string[];
    subject?: string;
    issuer?: string;
    jwtid?: string;
    mutatePayload?: boolean;
    noTimestamp?: boolean;
  }
}
