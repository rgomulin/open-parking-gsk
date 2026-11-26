-- Явный тип лица вместо перегруженного isMember: MEMBER / OWNER / STAFF.
CREATE TYPE "PersonType" AS ENUM ('MEMBER', 'OWNER', 'STAFF');

ALTER TABLE "User" ADD COLUMN "personType" "PersonType" NOT NULL DEFAULT 'MEMBER';

-- Переносим данные: член ГСК остаётся MEMBER; нечлен с местом становится OWNER;
-- нечлен без мест (охрана, бухгалтер, сторонний председатель) — STAFF.
UPDATE "User" u
SET "personType" = CASE
  WHEN u."isMember" THEN 'MEMBER'::"PersonType"
  WHEN EXISTS (SELECT 1 FROM "ParkingSpot" s WHERE s."ownerId" = u."id") THEN 'OWNER'::"PersonType"
  ELSE 'STAFF'::"PersonType"
END;

-- У сотрудника не может быть выписки ЕГРН как у собственника.
UPDATE "User" SET "egrnDetails" = NULL WHERE "personType" = 'STAFF';

ALTER TABLE "User" DROP COLUMN "isMember";

-- 338-ФЗ: членом правления может быть только член ГСК.
ALTER TABLE "User" ADD CONSTRAINT "User_board_member_is_member"
  CHECK ("role" <> 'BOARD_MEMBER' OR "personType" = 'MEMBER');

-- Сотрудник не является собственником, поэтому у него не должно быть ЕГРН.
ALTER TABLE "User" ADD CONSTRAINT "User_staff_no_egrn"
  CHECK ("personType" <> 'STAFF' OR "egrnDetails" IS NULL);

-- Запрет владения машино-местом для сотрудника (межтабличная проверка триггером).
CREATE OR REPLACE FUNCTION gsk_spot_owner_not_staff() RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "User" u
    WHERE u."id" = NEW."ownerId" AND u."personType" = 'STAFF'
  ) THEN
    RAISE EXCEPTION 'Сотрудник ГСК не может быть собственником машино-места';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ParkingSpot_owner_not_staff"
  BEFORE INSERT OR UPDATE OF "ownerId" ON "ParkingSpot"
  FOR EACH ROW EXECUTE FUNCTION gsk_spot_owner_not_staff();

-- Нельзя сделать сотрудником пользователя, у которого уже есть машино-места.
CREATE OR REPLACE FUNCTION gsk_user_not_staff_with_spots() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."personType" = 'STAFF' AND EXISTS (
    SELECT 1 FROM "ParkingSpot" s WHERE s."ownerId" = NEW."id"
  ) THEN
    RAISE EXCEPTION 'Пользователь с машино-местами не может быть сотрудником';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_not_staff_with_spots"
  BEFORE UPDATE OF "personType" ON "User"
  FOR EACH ROW EXECUTE FUNCTION gsk_user_not_staff_with_spots();
