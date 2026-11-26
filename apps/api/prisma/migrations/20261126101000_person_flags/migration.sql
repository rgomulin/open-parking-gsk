-- Отделяем признаки друг от друга: STAFF — работа в ГСК, а не «тип лица».
-- Член ГСК может работать в ГСК; собственник без членства тоже может быть сотрудником.

-- Убираем прежние проверки и триггеры, основанные на personType.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_board_member_is_member";
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_staff_no_egrn";
DROP TRIGGER IF EXISTS "ParkingSpot_owner_not_staff" ON "ParkingSpot";
DROP TRIGGER IF EXISTS "User_not_staff_with_spots" ON "User";
DROP FUNCTION IF EXISTS gsk_spot_owner_not_staff();
DROP FUNCTION IF EXISTS gsk_user_not_staff_with_spots();

ALTER TABLE "User" ADD COLUMN "isMember" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "isOwnerNonMember" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "isStaff" BOOLEAN NOT NULL DEFAULT false;

UPDATE "User"
SET "isMember" = ("personType" = 'MEMBER'),
    "isOwnerNonMember" = ("personType" = 'OWNER'),
    "isStaff" = ("personType" = 'STAFF');

ALTER TABLE "User" DROP COLUMN "personType";
DROP TYPE "PersonType";

-- Нельзя быть одновременно членом ГСК и собственником-нечленом.
ALTER TABLE "User" ADD CONSTRAINT "User_member_owner_exclusive"
  CHECK (NOT ("isMember" AND "isOwnerNonMember"));

-- 338-ФЗ: член правления — только член ГСК.
ALTER TABLE "User" ADD CONSTRAINT "User_board_member_is_member"
  CHECK ("role" <> 'BOARD_MEMBER' OR "isMember");

-- Местом может владеть только член ГСК или собственник без членства.
CREATE OR REPLACE FUNCTION gsk_spot_owner_is_owner() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "User" u
    WHERE u."id" = NEW."ownerId" AND (u."isMember" OR u."isOwnerNonMember")
  ) THEN
    RAISE EXCEPTION 'Владелец машино-места должен быть членом ГСК или собственником без членства';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ParkingSpot_owner_is_owner"
  BEFORE INSERT OR UPDATE OF "ownerId" ON "ParkingSpot"
  FOR EACH ROW EXECUTE FUNCTION gsk_spot_owner_is_owner();

-- Пользователь с местами не может потерять оба признака владельца.
CREATE OR REPLACE FUNCTION gsk_user_spots_require_owner_flag() RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ParkingSpot" s WHERE s."ownerId" = NEW."id")
     AND NOT (NEW."isMember" OR NEW."isOwnerNonMember") THEN
    RAISE EXCEPTION 'Пользователь с машино-местами должен быть членом ГСК или собственником без членства';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_spots_require_owner_flag"
  BEFORE UPDATE OF "isMember", "isOwnerNonMember" ON "User"
  FOR EACH ROW EXECUTE FUNCTION gsk_user_spots_require_owner_flag();
