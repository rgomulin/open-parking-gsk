import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { BankRequisites } from '@gsk/shared';
import { Icon } from './Icon';
import { formatMoney } from './ui';

interface PaymentQrBlockProps {
  /** Готовая строка ГОСТ Р 56042-2014. */
  qrString: string;
  requisites: BankRequisites | null;
  caption?: string;
}

function qrFields(qrString: string): Record<string, string> {
  return Object.fromEntries(
    qrString
      .split('|')
      .slice(1)
      .map((part) => {
        const separator = part.indexOf('=');
        return separator < 0
          ? ['', '']
          : [part.slice(0, separator), part.slice(separator + 1)];
      }),
  );
}

/**
 * QR-код и банковские реквизиты рядом с ним. Реквизиты полупрозрачны и плавно
 * проявляются при наведении; на тач-устройствах — по тапу (hover там ненадёжен).
 */
export function PaymentQrBlock({
  qrString,
  requisites,
  caption = 'Реквизиты для оплаты (ГОСТ Р 56042-2014)',
}: PaymentQrBlockProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const fields = qrFields(qrString);
  const sumKopecks = Number(fields.Sum ?? 0);

  const rows: Array<[string, string]> = requisites
    ? [
        ['Получатель', requisites.name],
        ['ИНН', requisites.inn],
        ...(requisites.kpp ? ([['КПП', requisites.kpp]] as Array<[string, string]>) : []),
        ['Р/с', requisites.account],
        ['Банк', requisites.bankName],
        ['БИК', requisites.bik],
        ['К/с', requisites.corrAccount],
        ['Назначение платежа', fields.Purpose ?? ''],
        ['Сумма', formatMoney(sumKopecks)],
      ]
    : [];

  const copy = async (): Promise<void> => {
    const text = [`Назначение платежа: ${fields.Purpose ?? ''}`, ...rows.map(([label, value]) => `${label}: ${value}`)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <p className="mb-3 text-xs font-semibold text-slate-600">{caption}</p>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="mx-auto shrink-0 rounded-xl bg-white p-2 ring-1 ring-slate-200 sm:mx-0">
          <QRCodeSVG value={qrString} size={140} level="M" aria-label="QR-код для оплаты" />
        </div>
        <div
          role="button"
          tabIndex={0}
          onClick={() => setRevealed(true)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') setRevealed(true);
          }}
          className={`group min-w-0 flex-1 cursor-pointer transition-opacity duration-300 ${
            revealed ? 'opacity-100' : 'opacity-40 hover:opacity-100 focus:opacity-100'
          }`}
        >
          <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-[11px] leading-snug text-slate-700">
            {rows.map(([label, value]) => (
              <div key={label} className="flex flex-wrap gap-x-1">
                <dt className="shrink-0 font-semibold text-slate-500">{label}:</dt>
                <dd className="min-w-0 break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              void copy();
            }}
            className="btn-secondary mt-3 !px-2.5 !py-1.5 text-[11px]"
          >
            <Icon name={copied ? 'check' : 'copy'} size={14} />
            {copied ? 'Скопировано' : 'Скопировать реквизиты'}
          </button>
          {!revealed && (
            <p className="mt-2 text-[10px] text-slate-400">Нажмите на реквизиты, чтобы проявить</p>
          )}
        </div>
      </div>
    </div>
  );
}
