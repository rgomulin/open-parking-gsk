-- CreateEnum
CREATE TYPE "public"."BoardMeetingStatus" AS ENUM ('SCHEDULING', 'SCHEDULED', 'HELD', 'CANCELLED');

-- CreateEnum
CREATE TYPE "public"."BoardMeetingResponseType" AS ENUM ('CONFIRM', 'PROPOSE_DATE');

-- CreateTable
CREATE TABLE "public"."BoardMeeting" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "agenda" TEXT NOT NULL,
    "proposedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "status" "public"."BoardMeetingStatus" NOT NULL DEFAULT 'SCHEDULING',
    "scheduledAt" TIMESTAMP(3),
    "place" TEXT,
    "agreedAt" TIMESTAMP(3),
    "heldAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BoardMeetingParticipant" (
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "BoardMeetingParticipant_pkey" PRIMARY KEY ("meetingId","userId")
);

-- CreateTable
CREATE TABLE "public"."BoardMeetingResponse" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "public"."BoardMeetingResponseType" NOT NULL,
    "proposedAt" TIMESTAMP(3),
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardMeetingResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BoardMeetingResponse_meetingId_userId_key" ON "public"."BoardMeetingResponse"("meetingId", "userId");

-- AddForeignKey
ALTER TABLE "public"."BoardMeeting" ADD CONSTRAINT "BoardMeeting_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingParticipant" ADD CONSTRAINT "BoardMeetingParticipant_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "public"."BoardMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingParticipant" ADD CONSTRAINT "BoardMeetingParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingResponse" ADD CONSTRAINT "BoardMeetingResponse_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "public"."BoardMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingResponse" ADD CONSTRAINT "BoardMeetingResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
