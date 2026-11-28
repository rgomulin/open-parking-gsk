import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import * as XLSX from 'xlsx';
import { parseRegistryRows, registryImportSchema } from '@gsk/shared';
import type { RegistryImportResult, RegistryPreview } from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';
import { DEMO_MAX_USERS } from '../common/limits';

/** Спринт 9.4: разбор .xlsx и транзакционный импорт реестра (только ADMIN). */
@Injectable()
export class RegistryService {
  constructor(private readonly prisma: PrismaService) {}

  preview(buffer: Buffer): RegistryPreview {
    const book = XLSX.read(buffer, { type: 'buffer' });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw new BadRequestException('В файле нет листов');
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });
    return parseRegistryRows(raw);
  }

  async importRows(body: unknown): Promise<RegistryImportResult> {
    const parsed = registryImportSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        `Некорректные строки реестра: ${parsed.error.issues[0]?.message ?? 'проверьте файл'}`,
      );
    }

    const result: RegistryImportResult = {
      createdUsers: 0,
      updatedUsers: 0,
      createdSpots: 0,
      updatedSpots: 0,
      skippedRows: 0,
      temporaryPasswords: [],
    };

    await this.prisma.$transaction(async (tx) => {
      const seen = new Set<string>();
      let projectedUsers = await tx.user.count();
      for (const row of parsed.data.rows) {
        const login = row.phone ?? row.email ?? '';
        if (seen.has(login)) {
          result.skippedRows += 1;
          continue;
        }
        seen.add(login);

        let user = await tx.user.findFirst({
          where: {
            OR: [
              ...(row.phone ? [{ phone: row.phone }] : []),
              ...(row.email ? [{ email: row.email }] : []),
            ],
          },
          select: { id: true },
        });

        if (!user) {
          if (projectedUsers >= DEMO_MAX_USERS) {
            result.skippedRows += 1;
            continue;
          }
          projectedUsers += 1;
          const password = randomBytes(9).toString('base64url');
          user = await tx.user.create({
            data: {
              fullName: row.fullName,
              phone: row.phone ?? null,
              email: row.email ?? null,
              passwordHash: await hash(password, 10),
              role: row.role as never,
              isMember: row.isMember,
              isOwnerNonMember: row.isOwnerNonMember,
              isStaff: row.isStaff,
              egrnDetails: row.egrnDetails ?? null,
            },
            select: { id: true },
          });
          await tx.notificationPreference.create({ data: { userId: user.id } });
          result.createdUsers += 1;
          result.temporaryPasswords.push({ login, password });
        } else {
          await tx.user.update({
            where: { id: user.id },
            data: {
              fullName: row.fullName,
              role: row.role as never,
              isMember: row.isMember,
              isOwnerNonMember: row.isOwnerNonMember,
              isStaff: row.isStaff,
              egrnDetails: row.egrnDetails ?? null,
            },
          });
          result.updatedUsers += 1;
        }

        if (row.spotNumber) {
          const area = new Prisma.Decimal((row.areaSqm ?? '0').replace(',', '.'));
          const existing = await tx.parkingSpot.findUnique({
            where: { number: row.spotNumber },
            select: { id: true },
          });
          if (existing) {
            await tx.parkingSpot.update({
              where: { id: existing.id },
              data: { ownerId: user.id, level: row.level ?? null, areaSqm: area },
            });
            result.updatedSpots += 1;
          } else {
            await tx.parkingSpot.create({
              data: {
                number: row.spotNumber,
                ownerId: user.id,
                level: row.level ?? null,
                areaSqm: area,
              },
            });
            result.createdSpots += 1;
          }
        }
      }
    });

    return result;
  }
}
