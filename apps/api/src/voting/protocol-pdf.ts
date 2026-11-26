import * as pdfMake from 'pdfmake/build/pdfmake';
import * as vfsFonts from 'pdfmake/build/vfs_fonts';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

/**
 * Печатный проект протокола общего собрания. Локальные шрифты pdfmake
 * передаются явно, чтобы кириллица корректно встраивалась в PDF на сервере.
 */
export function buildProtocolPdf(definition: TDocumentDefinitions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const pdf = pdfMake.createPdf(
        definition,
        undefined,
        undefined,
        vfsFonts as unknown as Record<string, string>,
      );
      pdf.getBuffer(resolve);
    } catch (error) {
      reject(error);
    }
  });
}
