import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  GOVERNANCE_MANAGER_ROLES,
  OWNER_PORTAL_ROLES,
  createDocumentSchema,
  updateDocumentSchema,
} from '@gsk/shared';
import type { CreateDocumentDto, GskDocumentView, UpdateDocumentDto } from '@gsk/shared';
import { memoryStorage } from 'multer';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { GOV_DOC_MAX_BYTES, GOV_DOC_MIME_TYPES } from '../storage/storage.service';
import { DocumentsService } from './documents.service';

const documentUpload = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: GOV_DOC_MAX_BYTES, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!(GOV_DOC_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(
        new BadRequestException('Можно загрузить PDF, DOCX, XLSX или изображение'),
        false,
      );
      return;
    }
    callback(null, true);
  },
});

@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** Просмотр доступен всем владельцам мест (включая бухгалтера-собственника). */
  @Get('portal/documents')
  @Roles(...OWNER_PORTAL_ROLES)
  portalList(): Promise<GskDocumentView[]> {
    return this.documents.list();
  }

  @Get('portal/documents/:id/url')
  @Roles(...OWNER_PORTAL_ROLES)
  portalUrl(@Param('id') id: string): Promise<{ url: string | null; fileName: string }> {
    return this.documents.signedUrl(id);
  }

  @Get('admin/documents')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  adminList(): Promise<GskDocumentView[]> {
    return this.documents.list();
  }

  @Post('admin/documents')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  @UseInterceptors(documentUpload)
  upload(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File,
    @Body(new ZodPipe(createDocumentSchema)) dto: CreateDocumentDto,
  ): Promise<GskDocumentView> {
    if (!file) throw new BadRequestException('Выберите файл документа');
    return this.documents.create(dto, file, user.sub);
  }

  @Get('admin/documents/:id/url')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  adminUrl(@Param('id') id: string): Promise<{ url: string | null; fileName: string }> {
    return this.documents.signedUrl(id);
  }

  @Patch('admin/documents/:id')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  rename(
    @Param('id') id: string,
    @Body(new ZodPipe(updateDocumentSchema)) dto: UpdateDocumentDto,
  ): Promise<GskDocumentView> {
    return this.documents.update(id, dto);
  }

  @Delete('admin/documents/:id')
  @Roles(...GOVERNANCE_MANAGER_ROLES)
  remove(@Param('id') id: string): Promise<{ id: string }> {
    return this.documents.remove(id);
  }
}
