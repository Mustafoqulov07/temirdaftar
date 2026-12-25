-- AlterTable
ALTER TABLE "users" ADD COLUMN     "refreshTokensRevokedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "customers_storeId_deletedAt_idx" ON "customers"("storeId", "deletedAt");

-- CreateIndex
CREATE INDEX "customers_storeId_phoneNumber_idx" ON "customers"("storeId", "phoneNumber");

-- CreateIndex
CREATE INDEX "debt_items_debtId_idx" ON "debt_items"("debtId");

-- CreateIndex
CREATE INDEX "debt_items_productId_idx" ON "debt_items"("productId");

-- CreateIndex
CREATE INDEX "debts_customerId_deletedAt_idx" ON "debts"("customerId", "deletedAt");

-- CreateIndex
CREATE INDEX "payments_customerId_deletedAt_idx" ON "payments"("customerId", "deletedAt");

-- CreateIndex
CREATE INDEX "products_storeId_idx" ON "products"("storeId");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

