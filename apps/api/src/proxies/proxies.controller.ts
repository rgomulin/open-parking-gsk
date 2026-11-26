import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  GOVERNANCE_MANAGER_ROLES,
  OWNER_PORTAL_ROLES,
  createProxySchema,
  proxyCandidateQuerySchema,
  proxyRejectSchema,
} from '@gsk/shared';
import type {
  CreateProxyDto,
  PortalProxyList,
  ProxyCandidateQueryDto,
  ProxyDocumentView,
  ProxyRejectDto,
} from '@gsk/shared';
import { memoryStorage } from 'multer';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { GOV_DOC_MAX_BYTES, PROXY_SCAN_MIME_TYPES } from '../storage/storage.service';
import { ProxiesService } from './proxies.service';

const proxyUpload = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: GOV_DOC_MAX_BYTES, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!(PROXY_SCAN_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(new BadRequestException('Можно загрузить скан PDF или изображение'), false);
      return;
    }
    callback(null, true);
  },
});

@Controller()
export class ProxiesController {
  constructor(private readonly proxies: ProxiesService) {}

  @Get('portal/proxies')
  @Roles(...OWNER_PORTAL_ROLES)
  list(
    @CurrentUser() user: RequestUser,
    @Query(new ZodPipe(proxyCandidateQuerySchema)) query: ProxyCandidateQueryDto,
  ): Promise<PortalProxyList> {
    return this.proxies.portalList(user.sub, query);
  }

  @Get('portal/proxies/:id/url')
  @Roles(...OWNER_PORTAL_ROLES)
  portalUrl(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<{ url: string | null }> {
    return this.proxies.signedUrl(id, user.sub);
  }

  @Post('portal/proxies')
  @Roles(...OWNER_PORTAL_ROLES)
  @UseInterceptors(proxyUpload)
  create(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File,
    @Body(new ZodPipe(createProxySchema)) dto: CreateProxyDto,
  ): Promise<ProxyDocumentView> {
    if (!file) throw new BadRequestException('Прикрепите скан подписанной доверенности');
    return this.proxies.create(user.sub, dto, file);
  }

  @Delete('portal/proxies/:id')
  @Roles(...OWNER_PORTAL_ROLES)
  revoke(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<{ id: string }> {
    return this.proxies.revoke(id, user.sub);
  }

  @Get('admin/proxies')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  adminList(): Promise<ProxyDocumentView[]> {
    return this.proxies.adminList();
  }

  @Get('admin/proxies/:id/url')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  adminUrl(@Param('id') id: string): Promise<{ url: string | null }> {
    return this.proxies.signedUrl(id);
  }

  @Post('admin/proxies/:id/approve')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  approve(@Param('id') id: string): Promise<ProxyDocumentView> {
    return this.proxies.approve(id);
  }

  @Post('admin/proxies/:id/reject')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  reject(
    @Param('id') id: string,
    @Body(new ZodPipe(proxyRejectSchema)) dto: ProxyRejectDto,
  ): Promise<ProxyDocumentView> {
    return this.proxies.reject(id, dto);
  }

  @Delete('admin/proxies/:id')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  delete(@Param('id') id: string): Promise<{ id: string }> {
    return this.proxies.deleteAdmin(id);
  }
}
