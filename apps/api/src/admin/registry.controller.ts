import { BadRequestException, Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@gsk/shared';
import type { RegistryImportDto, RegistryImportResult, RegistryPreview } from '@gsk/shared';
import { memoryStorage } from 'multer';
import { Roles } from '../common/roles.decorator';
import { RegistryService } from './registry.service';

const XLSX_MIME = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

const registryUpload = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!XLSX_MIME.includes(file.mimetype)) {
      callback(new BadRequestException('Можно загрузить только файл .xlsx'), false);
      return;
    }
    callback(null, true);
  },
});

/** Спринт 9.4: импорт реестра доступен только администратору. */
@Controller('admin/registry')
@Roles(UserRole.ADMIN)
export class RegistryController {
  constructor(private readonly registry: RegistryService) {}

  @Post('preview')
  @UseInterceptors(registryUpload)
  preview(@UploadedFile() file: Express.Multer.File): RegistryPreview {
    if (!file) throw new BadRequestException('Прикрепите файл .xlsx');
    return this.registry.preview(file.buffer);
  }

  @Post('import')
  import(@Body() dto: RegistryImportDto): Promise<RegistryImportResult> {
    return this.registry.importRows(dto);
  }
}
