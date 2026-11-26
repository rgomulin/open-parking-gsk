import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { invoiceDueDate, type PortalInvoiceView } from '@gsk/shared';
import { loadPdfMake } from './pdfLoader';

function money(kopecks: number): string {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' }).format(
    kopecks / 100,
  );
}

/** Библиотеку QR грузим лениво — она нужна только при скачивании квитанции. */
async function renderQr(value: string): Promise<string> {
  const module = await import('qrcode');
  const QRCode = (module as unknown as { default?: typeof import('qrcode') }).default ?? module;
  return QRCode.toDataURL(value, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 320,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}

function qrFields(qrString: string | null): Record<string, string> {
  if (!qrString) return {};
  return Object.fromEntries(
    qrString
      .split('|')
      .slice(1)
      .map((part) => {
        const separator = part.indexOf('=');
        return separator < 0 ? ['', ''] : [part.slice(0, separator), part.slice(separator + 1)];
      }),
  );
}

function doc(invoice: PortalInvoiceView, qrImage: string | null): TDocumentDefinitions {
  const requisites = invoice.requisites;
  const fields = qrFields(invoice.qrString);
  const due = invoiceDueDate(invoice.period);
  const dueText = due ? `${due.slice(8, 10)}.${due.slice(5, 7)}.${due.slice(0, 4)}` : '—';

  // Шапка: заголовок слева, QR того же размера справа, верхушки выровнены по колонкам.
  const header: Content = {
    columns: [
      {
        width: '*',
        stack: [
          { text: `Квитанция за ${invoice.period}`, style: 'title' },
          {
            text: `Машино-место № ${invoice.spotNumber} · ${invoice.ownerName}`,
            style: 'subtitle',
          },
          { text: `Срок оплаты: ${dueText}`, style: 'small', margin: [0, 0, 0, 4] as [number, number, number, number] },
          ...(invoice.qrString
            ? [{ text: invoice.qrString, style: 'faint', margin: [0, 2, 0, 0] as [number, number, number, number] }]
            : []),
        ],
      },
      ...(qrImage ? [{ width: 140, image: qrImage, margin: [0, 0, 0, 0] as [number, number, number, number] }] : []),
    ],
    margin: [0, 0, 0, 10] as [number, number, number, number],
  };

  const body: Content[] = [
    header,
    { text: 'Начисления', style: 'h2' },
    {
      table: {
        widths: ['*', '*'],
        body: [
          ['Начисление', 'Сумма'],
          ['Взнос', money(invoice.baseFeeKopecks)],
          [
            `Электроэнергия${
              invoice.consumption.hasReadings
                ? ` (Т1 ${invoice.consumption.consumptionT1}, Т2 ${invoice.consumption.consumptionT2} кВт·ч)`
                : ' (нет показаний)'
            }`,
            money(invoice.electricityKopecks),
          ],
          ...(invoice.targetFeeKopecks
            ? ([['Целевой взнос', money(invoice.targetFeeKopecks)]] as string[][])
            : []),
          ['Итого к оплате', money(invoice.totalKopecks)],
        ],
      },
      margin: [0, 0, 0, 4] as [number, number, number, number],
    },
    { text: invoice.purposeText, style: 'small', margin: [0, 0, 0, 4] as [number, number, number, number] },
    { text: 'Банковские реквизиты', style: 'h2' },
    {
      table: {
        widths: [110, '*'],
        body: [
          ...(requisites
            ? [
                ['Получатель', requisites.name],
                ['ИНН', requisites.inn],
                ...(requisites.kpp ? ([['КПП', requisites.kpp]] as string[][]) : []),
                ['Расчётный счёт', requisites.account],
                ['Банк', requisites.bankName],
                ['БИК', requisites.bik],
                ['Корр. счёт', requisites.corrAccount],
              ]
            : []),
          ['Назначение платежа', fields.Purpose ?? invoice.purposeText],
          ['Сумма', money(invoice.totalKopecks)],
        ],
      },
      style: 'small',
    },
    {
      text: 'Квитанция сформирована в личном кабинете ГСК. Оплата проверяется правлением.',
      style: 'small',
      margin: [0, 14, 0, 0] as [number, number, number, number],
    },
  ];

  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    info: { title: `Квитанция ${invoice.period} — место №${invoice.spotNumber}` },
    styles: {
      title: { fontSize: 18, bold: true },
      subtitle: { fontSize: 10, color: '#666666', margin: [0, 2, 0, 4] as [number, number, number, number] },
      h2: { fontSize: 13, bold: true, margin: [0, 10, 0, 4] as [number, number, number, number] },
      small: { fontSize: 9, color: '#333333' },
      faint: { fontSize: 7, color: '#9ca3af' },
    },
    content: body,
  };
}

export async function downloadInvoicePdf(invoice: PortalInvoiceView): Promise<void> {
  const [qrImage, pdfMake] = await Promise.all([
    invoice.qrString ? renderQr(invoice.qrString) : Promise.resolve(null),
    loadPdfMake(),
  ]);
  const fileName = `KVITANTSIYA_${invoice.period}_${invoice.spotNumber.replace(/[^\wА-Яа-я-]/g, '')}.pdf`;
  pdfMake.createPdf(doc(invoice, qrImage)).download(fileName);
}
