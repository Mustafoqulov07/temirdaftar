import { execSync } from 'child_process';

// Integration tests never touch the production database. By default they run
// against the disposable local Postgres used for development (port 51214).
// Override with TEST_DATABASE_URL for a dedicated test schema/database.
export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:51214/template1?sslmode=disable';

// Applies the Prisma schema to the test database (idempotent, no data loss).
export function ensureTestDatabase() {
  execSync('npx prisma db push --accept-data-loss', {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdio: 'inherit',
  });
}

// Deletes all rows but keeps the schema. Never use on production.
export async function truncateDatabase(prisma: any) {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE refresh_tokens, payments, debt_items, debts, customers, products, stores, users RESTART IDENTITY CASCADE',
  );
}
