-- Спринт 4.1: доверенность выдаётся внешнему представителю по защищённой ссылке.
ALTER TABLE "public"."ProxyDocument"
  ADD COLUMN "agentFullName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "token" TEXT,
  ADD COLUMN "isRevoked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "accessCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "firstAccessedAt" TIMESTAMP(3),
  ADD COLUMN "lastAccessedAt" TIMESTAMP(3),
  ADD COLUMN "lastAccessIp" TEXT;

-- Сохраняем ФИО уже зарегистрированных представителей из прежней модели.
UPDATE "public"."ProxyDocument" p
SET "agentFullName" = COALESCE(u."fullName", 'Внешний представитель')
FROM "public"."User" u
WHERE p."agentId" = u."id";

UPDATE "public"."ProxyDocument"
SET "token" = md5(random()::text || clock_timestamp()::text) ||
              md5(random()::text || clock_timestamp()::text)
WHERE "token" IS NULL;

ALTER TABLE "public"."ProxyDocument" ALTER COLUMN "token" SET NOT NULL;
CREATE UNIQUE INDEX "ProxyDocument_token_key" ON "public"."ProxyDocument"("token");
CREATE INDEX "ProxyDocument_principalId_createdAt_idx" ON "public"."ProxyDocument"("principalId", "createdAt");

DROP INDEX IF EXISTS "public"."ProxyDocument_agentId_isApproved_validUntil_idx";
ALTER TABLE "public"."ProxyDocument" DROP CONSTRAINT IF EXISTS "ProxyDocument_agentId_fkey";
ALTER TABLE "public"."ProxyDocument" DROP COLUMN "agentId";

-- Голос по доверенности может быть подан без аккаунта User.
ALTER TABLE "public"."Vote" DROP CONSTRAINT IF EXISTS "Vote_voterId_fkey";
ALTER TABLE "public"."Vote" ALTER COLUMN "voterId" DROP NOT NULL;
ALTER TABLE "public"."Vote" ADD CONSTRAINT "Vote_voterId_fkey"
  FOREIGN KEY ("voterId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
