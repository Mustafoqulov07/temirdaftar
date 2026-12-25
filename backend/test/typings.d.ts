// Runtime-only modules used by e2e tests. These are provided by the Jest
// runtime (ts-jest + supertest + jsonwebtoken) and are not imported by the
// application code, so we only need minimal declarations for tsc --noEmit.
declare module '@jest/globals' {
  export const describe: any;
  export const it: any;
  export const expect: any;
  export const beforeAll: any;
  export const beforeEach: any;
  export const afterAll: any;
}

declare module 'jsonwebtoken' {
  export function sign(payload: any, secretOrPrivateKey: string | Buffer, options?: { expiresIn?: string }): string;
  export function verify(token: string, secretOrPublicKey: string | Buffer): any;
}
