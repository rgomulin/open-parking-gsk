import type pdfmake from 'pdfmake/build/pdfmake';

/**
 * pdfmake и vfs с кириллицей грузятся лениво. В Vite CJS-модуль pdfmake
 * приходит как `default`, поэтому нужно развернуть его явно: вызов
 * `createPdf` на самом module namespace не работает.
 */
export async function loadPdfMake(): Promise<typeof pdfmake> {
  const [module, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const candidate = module as unknown as { default?: typeof pdfmake } & typeof pdfmake;
  const pdf = (candidate.default ?? candidate) as typeof pdfmake;
  const fonts = (fontsModule as { default?: unknown }).default ?? fontsModule;
  pdf.vfs = fonts as typeof pdf.vfs;
  return pdf;
}
