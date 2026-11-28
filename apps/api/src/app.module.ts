import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { DemoModule } from './demo/demo.module';
import { DocumentsModule } from './documents/documents.module';
import { ProxiesModule } from './proxies/proxies.module';
import { AccountantScopeGuard } from './auth/guards/accountant-scope.guard';
import { ConsentGuard } from './auth/guards/consent.guard';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { HealthController } from './health.controller';
import { MeetingsModule } from './meetings/meetings.module';
import { MetersModule } from './meters/meters.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PortalModule } from './portal/portal.module';
import { PrismaModule } from './prisma/prisma.module';
import { SecurityModule } from './security/security.module';
import { SettingsModule } from './settings/settings.module';
import { StorageModule } from './storage/storage.module';
import { UsersModule } from './users/users.module';
import { VotingModule } from './voting/voting.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    PrismaModule,
    StorageModule,
    ScheduleModule.forRoot(),
    AuthModule,
    UsersModule,
    SettingsModule,
    PortalModule,
    MetersModule,
    BillingModule,
    DemoModule,
    SecurityModule,
    NotificationsModule,
    AdminModule,
    DocumentsModule,
    ProxiesModule,
    VotingModule,
    MeetingsModule,
  ],
  controllers: [HealthController],
  providers: [
    // Порядок важен: JWT -> согласие 152-ФЗ -> роли.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ConsentGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AccountantScopeGuard },
  ],
})
export class AppModule {}
