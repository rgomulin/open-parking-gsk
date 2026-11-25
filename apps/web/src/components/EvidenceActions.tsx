import { useState } from 'react';
import type { EvidencePackage, MemberEvidencePackage } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { buildEvidenceArchive, downloadBlob } from '../utils/evidenceArchive';
import {
  downloadPdf,
  fullEvidencePdf,
  memberEvidencePdf,
  openPdf,
  pdfBlob,
} from '../utils/evidencePdf';

type Kind = 'member' | 'full';
type AnyPackage = MemberEvidencePackage | EvidencePackage;

interface Props {
  pollId: string;
  canSwitch?: boolean;
  /** Если указан, пакет готовится для этого пайщика (-ами правления/администратором). */
  targetUserId?: string;
}

/** Одна строка действий; для правления добавляется переключатель пакета. */
export function EvidenceActions({ pollId, canSwitch = false, targetUserId }: Props) {
  const [kind, setKind] = useState<Kind>('member');
  const [cache, setCache] = useState<Record<Kind, AnyPackage | null>>({
    member: null,
    full: null,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const path = targetUserId
    ? `/admin/polls/${pollId}/member-evidence?userId=${encodeURIComponent(targetUserId)}`
    : kind === 'member'
      ? `/portal/polls/${pollId}/my-evidence`
      : `/admin/polls/${pollId}/evidence`;
  const baseName = targetUserId
    ? `member-${targetUserId}-${pollId}`
    : kind === 'member'
      ? `my-evidence-${pollId}`
      : `evidence-${pollId}`;

  const load = async (): Promise<AnyPackage> => {
    if (cache[kind]) return cache[kind]!;
    const data = await api<AnyPackage>(path);
    setCache((previous) => ({ ...previous, [kind]: data }));
    return data;
  };

  const run = async (action: string, handler: (pkg: AnyPackage) => Promise<void> | void) => {
    setBusy(action);
    setError(null);
    try {
      await handler(await load());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const docFor = (pkg: AnyPackage) =>
    kind === 'member' && 'myBallots' in pkg
      ? memberEvidencePdf(pkg as MemberEvidencePackage)
      : fullEvidencePdf(pkg as EvidencePackage);

  const switchKind = (next: Kind) => {
    setKind(next);
    setError(null);
  };

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      {canSwitch && !targetUserId && (
        <div className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ['member', 'Мой пакет'],
              ['full', 'Полный пакет'],
            ] as Array<[Kind, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => switchKind(value)}
              className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                kind === value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() =>
            void run('json', (pkg) => {
              downloadBlob(
                new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' }),
                `${baseName}.json`,
              );
            })
          }
        >
          {busy === 'json' ? '…' : 'JSON'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() => void run('pdf', (pkg) => downloadPdf(docFor(pkg), `${baseName}.pdf`))}
        >
          {busy === 'pdf' ? '…' : 'Скачать PDF'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() => void run('open', (pkg) => openPdf(docFor(pkg)))}
        >
          {busy === 'open' ? '…' : 'Открыть PDF'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() =>
            void run('zip', async (pkg) => {
              const pdf = await pdfBlob(docFor(pkg));
              const archive = await buildEvidenceArchive(baseName, pkg, pdf);
              downloadBlob(archive, `${baseName}.zip`);
            })
          }
        >
          {busy === 'zip' ? '…' : 'Архив JSON+PDF'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
