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

interface Props {
  pollId: string;
  kind: 'member' | 'full';
}

type AnyPackage = MemberEvidencePackage | EvidencePackage;

export function EvidenceActions({ pollId, kind }: Props) {
  const [cached, setCached] = useState<AnyPackage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const path =
    kind === 'member'
      ? `/portal/polls/${pollId}/my-evidence`
      : `/admin/polls/${pollId}/evidence`;
  const baseName =
    kind === 'member' ? `my-evidence-${pollId}` : `evidence-${pollId}`;

  const load = async (): Promise<AnyPackage> => {
    if (cached) return cached;
    const data = await api<AnyPackage>(path);
    setCached(data);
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

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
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
          onClick={() =>
            void run('pdf', (pkg) => downloadPdf(docFor(pkg), `${baseName}.pdf`))
          }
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
