import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import type { ParkingSpot, User } from '@prisma/client';
import type {
  AuthResponse,
  AuthUser,
  FlashCallChallenge,
  FlashCallRequestDto,
  FlashCallVerifyDto,
  LoginByEmailDto,
  LoginByPhoneDto,
} from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';
import { FlashCallProvider } from './flash-call/flash-call.provider';

type UserWithSpots = User & { spots: ParkingSpot[] };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly flashCall: FlashCallProvider,
  ) {}

  async loginByPhone(dto: LoginByPhoneDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: { spots: true },
    });
    await this.assertPassword(user, dto.password);
    return this.buildAuth(user!);
  }

  async loginByEmail(dto: LoginByEmailDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { spots: true },
    });
    await this.assertPassword(user, dto.password);
    return this.buildAuth(user!);
  }

  /** Эмуляция звонка-сброса: «входящий» номер и код показываются на экране входа. */
  async requestFlashCall(dto: FlashCallRequestDto): Promise<FlashCallChallenge> {
    const { expiresAt, requestId, incomingPhone } = await this.flashCall.request(dto.phone);
    return {
      requestId,
      expiresInSeconds: Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)),
      incomingPhone,
      emulated: true,
    };
  }

  async verifyFlashCall(dto: FlashCallVerifyDto): Promise<AuthResponse> {
    const valid = await this.flashCall.verify(dto.phone, dto.code, dto.requestId);
    if (!valid) throw new UnauthorizedException('Неверный или истёкший код звонка-сброса');

    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: { spots: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Пользователь с таким номером не найден');
    }
    return this.buildAuth(user);
  }

  async getMe(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { spots: true },
    });
    if (!user) throw new UnauthorizedException('Пользователь не найден');
    return this.toAuthUser(user);
  }

  /** 152-ФЗ: явное согласие фиксируется текущей датой. */
  async acceptConsent(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { pdnConsentAt: new Date() },
      include: { spots: true },
    });
    return this.toAuthUser(user);
  }

  private async assertPassword(user: UserWithSpots | null, password: string): Promise<void> {
    if (!user || !user.isActive || !user.passwordHash) {
      throw new UnauthorizedException('Неверные учётные данные');
    }
    if (!(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Неверные учётные данные');
    }
  }

  private buildAuth(user: UserWithSpots): AuthResponse {
    return {
      accessToken: this.jwt.sign({
        sub: user.id,
        role: user.role,
        isMember: user.isMember,
        isOwnerNonMember: user.isOwnerNonMember,
        isStaff: user.isStaff,
        fullName: user.fullName,
      }),
      user: this.toAuthUser(user),
    };
  }

  private toAuthUser(user: UserWithSpots): AuthUser {
    return {
      id: user.id,
      phone: user.phone,
      email: user.email,
      fullName: user.fullName,
      role: user.role as AuthUser['role'],
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
      egrnDetails: user.egrnDetails,
      pdnConsentAt: user.pdnConsentAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      spots: user.spots.map((spot) => ({
        id: spot.id,
        number: spot.number,
        level: spot.level,
        areaSqm: spot.areaSqm.toString(),
      })),
    };
  }
}
