import JSZip from 'jszip';

/** Собирает JSON + PDF в один ZIP-архив. */
export async function buildEvidenceArchive(
  baseName: string,
  json: unknown,
  pdf: Blob,
): Promise<Blob> {
  const zip = new JSZip();
  zip.file(`${baseName}.json`, JSON.stringify(json, null, 2));
  zip.file(`${baseName}.pdf`, pdf);
  return zip.generateAsync({ type: 'blob' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
