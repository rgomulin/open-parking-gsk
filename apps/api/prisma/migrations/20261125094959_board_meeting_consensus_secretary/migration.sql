-- AlterEnum
ALTER TYPE "public"."BoardMeetingStatus" ADD VALUE 'AGREED';

-- AlterTable
ALTER TABLE "public"."BoardMeeting" ADD COLUMN     "consensusDate" TIMESTAMP(3),
ADD COLUMN     "secretaryId" TEXT;

-- AlterTable
ALTER TABLE "public"."BoardMeetingResponse" ADD COLUMN     "agreedToAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."BoardMeetingDocument" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardMeetingDocument_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "public"."BoardMeeting" ADD CONSTRAINT "BoardMeeting_secretaryId_fkey" FOREIGN KEY ("secretaryId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingDocument" ADD CONSTRAINT "BoardMeetingDocument_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "public"."BoardMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BoardMeetingDocument" ADD CONSTRAINT "BoardMeetingDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
