import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { canAssignRole } from '@gsk/shared';
import type { CreateUserDto, UpdateProfileDto, UpdateRoleDto } from '@gsk/shared';
import { hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { DEMO_MAX_USERS } from '../common/limits';

const flagsSelect = {
  isMember: true,
  isOwnerNonMember: true,
  isStaff: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    if (!canAssignRole(dto.role, dto.isMember)) {
      throw new ForbiddenException('Членом правления можно назначить только члена ГСК');
    }
    try {
      const passwordHash = await hash(dto.password, 10);
      return await this.prisma.$transaction(async (tx) => {
        const count = await tx.user.count();
        if (count >= DEMO_MAX_USERS) {
          throw new ForbiddenException(`Достигнут лимит пользователей демо: ${DEMO_MAX_USERS}`);
        }
        const user = await tx.user.create({
          data: {
            fullName: dto.fullName,
            phone: dto.phone ?? null,
            email: dto.email ?? null,
            passwordHash,
            role: dto.role as never,
            isMember: dto.isMember,
            isOwnerNonMember: dto.isOwnerNonMember,
            isStaff: dto.isStaff,
            egrnDetails: dto.egrnDetails ?? null,
          },
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            role: true,
            ...flagsSelect,
            egrnDetails: true,
          },
        });
        // Все флаги NotificationPreference по умолчанию true (значения БД).
        await tx.notificationPreference.create({ data: { userId: user.id } });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Пользователь с таким телефоном или email уже существует');
      }
      throw error;
    }
  }

  list() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        phone: true,
        email: true,
        fullName: true,
        role: true,
        ...flagsSelect,
        egrnDetails: true,
        isActive: true,
        pdnConsentAt: true,
        createdAt: true,
        _count: { select: { spots: true } },
      },
    });
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { spots: true, notifPrefs: true },
    });
    if (!user) throw new NotFoundException('Пользователь не найден');
    return user;
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        ...flagsSelect,
        egrnDetails: true,
      },
    });
  }

  /**
   * 338-ФЗ: BOARD_MEMBER назначается только пользователям с isMember = true.
   * CHAIRMAN может быть как членом/собственником, так и сторонним сотрудником.
   * Проверки дублируют Zod-схему и CHECK-ограничения БД.
   */
  async updateRole(adminId: string, userId: string, dto: UpdateRoleDto) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Пользователь не найден');

    if (!canAssignRole(dto.role, dto.isMember)) {
      throw new ForbiddenException(
        'Членом правления можно назначить только члена ГСК (isMember = true)',
      );
    }
    if (target.id === adminId && dto.role !== 'ADMIN') {
      throw new ForbiddenException('Нельзя снять с себя роль администратора');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        role: dto.role,
        isMember: dto.isMember,
        isOwnerNonMember: dto.isOwnerNonMember,
        isStaff: dto.isStaff,
      },
      select: {
        id: true,
        fullName: true,
        role: true,
        ...flagsSelect,
        egrnDetails: true,
      },
    });
  }
}
