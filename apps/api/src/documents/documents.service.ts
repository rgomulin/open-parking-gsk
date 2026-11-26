import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateDocumentDto, GskDocumentView, UpdateDocumentDto } from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';
import { GovernanceStorageService } from '../storage/storage.service';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
  ) {}

  private async toView(document: {
    id: string;
    title: string;
    category: string;
    fileUrl: string;
    fileName: string | null;
    mimeType: string | null;
    sizeBytes: number | null;
    publishedAt: Date;
  }): Promise<GskDocumentView> {
    const key = this.storage.objectKey(document.fileUrl);
    return {
      id: document.id,
      title: document.title,
      category: document.category as GskDocumentView['category'],
      fileKey: document.fileUrl,
      fileName: document.fileName ?? key?.split('/').pop() ?? document.fileUrl,
      mimeType: document.mimeType ?? 'application/octet-stream',
      sizeBytes: document.sizeBytes,
      publishedAt: document.publishedAt.toISOString(),
      url: await this.storage.signedUrl(document.fileUrl),
    };
  }

  async list(): Promise<GskDocumentView[]> {
    const documents = await this.prisma.gskDocument.findMany({
      orderBy: [{ publishedAt: 'desc' }],
    });
    return Promise.all(documents.map((document) => this.toView(document)));
  }

  async create(
    dto: CreateDocumentDto,
    file: Express.Multer.File,
    userId: string,
  ): Promise<GskDocumentView> {
    const stored = await this.storage.put('documents', userId, file);
    const document = await this.prisma.gskDocument.create({
      data: {
        title: dto.title,
        category: dto.category,
        fileUrl: stored.key,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
      },
    });
    return this.toView(document);
  }

  async update(id: string, dto: UpdateDocumentDto): Promise<GskDocumentView> {
    const existing = await this.prisma.gskDocument.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Документ не найден');
    const document = await this.prisma.gskDocument.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
      },
    });
    return this.toView(document);
  }

  async remove(id: string): Promise<{ id: string }> {
    const document = await this.prisma.gskDocument.findUnique({ where: { id } });
    if (!document) throw new NotFoundException('Документ не найден');
    await this.prisma.gskDocument.delete({ where: { id } });
    await this.storage.remove(document.fileUrl);
    return { id };
  }

  /** Свежая подписанная ссылка: срок действия выданных ранее ссылок ограничен. */
  async signedUrl(id: string): Promise<{ url: string | null; fileName: string }> {
    const document = await this.prisma.gskDocument.findUnique({ where: { id } });
    if (!document) throw new NotFoundException('Документ не найден');
    return {
      url: await this.storage.signedUrl(document.fileUrl),
      fileName: document.fileName ?? document.fileUrl.split('/').pop() ?? 'document',
    };
  }
}
