import { useState } from 'react';
import type { BoardMeetingEvidencePackage } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { buildEvidenceArchive, downloadBlob } from '../utils/evidenceArchive';
import {
  boardMeetingEvidencePdf,
  downloadPdf,
  openPdf,
  pdfBlob,
} from '../utils/evidencePdf';

/** Выгрузка пакета доказательств заседания правления. */
export function MeetingEvidenceActions({ meetingId }: { meetingId: string }) {
  const [cached, setCached] = useState<BoardMeetingEvidencePackage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/board-meetings/${meetingId}/evidence`;
  const baseName = `board-meeting-${meetingId}`;

  const load = async (): Promise<BoardMeetingEvidencePackage> => {
    if (cached) return cached;
    const data = await api<BoardMeetingEvidencePackage>(path);
    setCached(data);
    return data;
  };

  const run = async (action: string, handler: (pkg: BoardMeetingEvidencePackage) => Promise<void> | void) => {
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
            void run('pdf', (pkg) => downloadPdf(boardMeetingEvidencePdf(pkg), `${baseName}.pdf`))
          }
        >
          {busy === 'pdf' ? '…' : 'Скачать PDF'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() => void run('open', (pkg) => openPdf(boardMeetingEvidencePdf(pkg)))}
        >
          {busy === 'open' ? '…' : 'Открыть PDF'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy !== null}
          onClick={() =>
            void run('zip', async (pkg) => {
              const pdf = await pdfBlob(boardMeetingEvidencePdf(pkg));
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
