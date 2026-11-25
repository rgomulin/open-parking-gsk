-- CreateEnum
CREATE TYPE "public"."SignatureMethod" AS ENUM ('SIMPLE_ESIA', 'ENHANCED_QUALIFIED');

-- CreateEnum
CREATE TYPE "public"."SignatureVerificationMode" AS ENUM ('MOCK', 'REAL');

-- CreateEnum
CREATE TYPE "public"."VoteAuditAction" AS ENUM ('VOTE_CAST', 'VOTE_REJECTED', 'SIGNATURE_REJECTED', 'EVIDENCE_EXPORTED');

-- CreateTable
CREATE TABLE "public"."VoteSignature" (
    "id" TEXT NOT NULL,
    "voteId" TEXT NOT NULL,
    "ballotCanonical" TEXT NOT NULL,
    "ballotHash" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "certificate" TEXT NOT NULL,
    "timestampToken" TEXT,
    "signerName" TEXT,
    "signerSnils" TEXT,
    "method" "public"."SignatureMethod" NOT NULL DEFAULT 'ENHANCED_QUALIFIED',
    "verificationMode" "public"."SignatureVerificationMode" NOT NULL DEFAULT 'MOCK',
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoteSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."VoteAuditLog" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "userId" TEXT,
    "action" "public"."VoteAuditAction" NOT NULL,
    "detail" TEXT,
    "ballotHash" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoteAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VoteSignature_voteId_key" ON "public"."VoteSignature"("voteId");

-- CreateIndex
CREATE INDEX "VoteAuditLog_pollId_createdAt_idx" ON "public"."VoteAuditLog"("pollId", "createdAt");

-- AddForeignKey
ALTER TABLE "public"."VoteSignature" ADD CONSTRAINT "VoteSignature_voteId_fkey" FOREIGN KEY ("voteId") REFERENCES "public"."Vote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."VoteAuditLog" ADD CONSTRAINT "VoteAuditLog_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "public"."Poll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."VoteAuditLog" ADD CONSTRAINT "VoteAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
