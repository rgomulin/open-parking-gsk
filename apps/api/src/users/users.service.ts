import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { canAssignRole } from '@gsk/shared';
import type { UpdateProfileDto, UpdateRoleDto } from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        phone: true,
        email: true,
        fullName: true,
        role: true,
        isMember: true,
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
        isMember: true,
        egrnDetails: true,
      },
    });
  }

  /**
   * 338-ФЗ: BOARD_MEMBER и CHAIRMAN назначаются только пользователям с isMember = true.
   * Проверка дублирует Zod-схему updateRoleSchema на случай прямых вызовов API.
   */
  async updateRole(adminId: string, userId: string, dto: UpdateRoleDto) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Пользователь не найден');

    if (!canAssignRole(dto.role, dto.isMember)) {
      throw new ForbiddenException(
        'Членом правления или председателем можно назначить только члена ГСК (isMember = true)',
      );
    }
    if (target.id === adminId && dto.role !== 'ADMIN') {
      throw new ForbiddenException('Нельзя снять с себя роль администратора');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { role: dto.role, isMember: dto.isMember },
      select: {
        id: true,
        fullName: true,
        role: true,
        isMember: true,
        egrnDetails: true,
      },
    });
  }
}
