import { useState } from 'react';
import {
  ADMIN_PANEL_ROLES,
  type BallotPreview,
  type EvidencePackage,
  type MemberEvidencePackage,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ErrorBox, formatDate, Loading, PageHeader, StatusBadge, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Poll, Spot } from '../types';

export function PollsPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<Poll[]>('/portal/polls');
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const canExport = user && ADMIN_PANEL_ROLES.includes(user.role);

  const vote = async (poll: Poll, questionId: string, optionId: string) => {
    setBusy(questionId);
    setMessage(null);
    setErrorText(null);
    try {
      const spots = await api<Spot[]>('/portal/spots');
      const spot = spots[0];
      if (!spot) throw new Error('У вас нет машино-места для голосования');

      const query = new URLSearchParams({
        spotId: spot.id,
        questionId,
        optionId,
      });
      const ballot = await api<BallotPreview>(`/portal/polls/${poll.id}/ballot?${query}`);

      // ДЕМО: вместо реальной УКЭП формируется подписанный «конверт» с хешем бюллетеня.
      const envelope = JSON.stringify({
        ballotHash: ballot.hash,
        signerName: user?.fullName ?? null,
        signerSnils: null,
      });
      const bytes = new TextEncoder().encode(envelope);
      let binary = '';
      bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
      });

      await api(`/portal/polls/${poll.id}/votes`, {
        method: 'POST',
        body: {
          spotId: spot.id,
          questionId,
          optionId,
          ballotHash: ballot.hash,
          signature: btoa(binary),
          certificate: 'MOCK-CERT',
          timestampToken: null,
          signerName: user?.fullName ?? null,
        },
      });
      setMessage('Голос принят, подпись проверена мок-верификатором.');
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const downloadJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadEvidence = async (pollId: string) => {
    try {
      downloadJson(
        `evidence-${pollId}.json`,
        await api<EvidencePackage>(`/admin/polls/${pollId}/evidence`),
      );
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  const downloadMyEvidence = async (pollId: string) => {
    try {
      downloadJson(
        `my-evidence-${pollId}.json`,
        await api<MemberEvidencePackage>(`/portal/polls/${pollId}/my-evidence`),
      );
    } catch (err) {
      setErrorText(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Голосования"
        subtitle="Общие собрания по 338-ФЗ: учитываются площадь или количество мест"
      />

      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <strong>Демонстрация подписания.</strong> Клик по кнопке формирует мок-подпись с хешем
        бюллетеня; сервер проверяет её через `MockBallotSignatureVerifier`. Для юридически
        значимого голосования вместо мока подключается УКЭП (Госключ / ФНС).
      </div>

      {message && <div className="mb-4"><SuccessNote>{message}</SuccessNote></div>}
      {errorText && <div className="mb-4"><ErrorBox message={errorText} /></div>}
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="card text-sm text-slate-500">Активных голосований нет.</p>}

      <div className="space-y-3">
        {data?.map((poll) => (
          <div key={poll.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{poll.title}</p>
                <p className="mt-1 text-sm text-slate-600">{poll.description}</p>
              </div>
              <StatusBadge status={poll.status} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="badge bg-brand-50 text-brand-700">
                {poll.voterScope === 'MEMBERS_ONLY' ? 'Только члены ГСК' : 'Все собственники'}
              </span>
              <span className="badge bg-slate-100 text-slate-600">Кворум {poll.quorumPercent}%</span>
              <span className="badge bg-slate-100 text-slate-600">до {formatDate(poll.endsAt)}</span>
              <span className="badge bg-slate-100 text-slate-600">голосов: {poll._count.votes}</span>
            </div>
            {poll.questions.map((question) => (
              <div key={question.id} className="mt-4">
                <p className="text-sm font-semibold text-slate-800">{question.text}</p>
                <div className="mt-2 space-y-2">
                  {question.options.map((option) => (
                    <label
                      key={option.id}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600"
                    >
                      <input
                        type="radio"
                        name={question.id}
                        checked={selected[question.id] === option.id}
                        onChange={() => setSelected({ ...selected, [question.id]: option.id })}
                        className="accent-brand-600"
                      />
                      {option.text}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn mt-3 !px-3 !py-2 text-xs"
                  disabled={!selected[question.id] || busy === question.id}
                  onClick={() => void vote(poll, question.id, selected[question.id])}
                >
                  {busy === question.id ? 'Подписываем…' : 'Подписать и проголосовать'}
                </button>
              </div>
            ))}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary !px-3 !py-2 text-xs"
                onClick={() => void downloadMyEvidence(poll.id)}
              >
                Мой пакет (JSON)
              </button>
              {canExport && (
                <button
                  type="button"
                  className="btn-secondary !px-3 !py-2 text-xs"
                  onClick={() => void downloadEvidence(poll.id)}
                >
                  Полный пакет доказательств (JSON)
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
