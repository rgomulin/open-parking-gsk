import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ADMIN_PANEL_ROLES,
  type BallotPreview,
  type BallotSpot,
  type CastVoteDto,
  type PollResultsView,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { EvidenceActions } from '../components/EvidenceActions';
import { Icon } from '../components/Icon';
import { MyVotingHistory } from '../components/MyVotingHistory';
import {
  ErrorBox,
  formatDate,
  formatNumber,
  Loading,
  PageHeader,
  StatusBadge,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Poll } from '../types';

interface VoteDraft {
  spotId: string;
  questionId: string;
  optionId: string;
}

/** ДЕМО: мок-подпись с хешом бюллетеня (заменяется УКЭП в бою). */
function mockSignature(ballotHash: string, fullName: string | undefined) {
  const envelope = JSON.stringify({
    ballotHash,
    signerName: fullName ?? null,
    signerSnils: null,
  });
  const bytes = new TextEncoder().encode(envelope);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return { signature: btoa(binary), certificate: 'MOCK-CERT' };
}

export function PollsPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<Poll[]>('/portal/polls');
  const canExport = Boolean(user && ADMIN_PANEL_ROLES.includes(user.role));

  return (
    <div>
      <PageHeader
        title="Голосования"
        subtitle="Общие собрания по 338-ФЗ: учитываются площадь или количество мест"
        action={
          <Link to="/proxies" className="btn-secondary shrink-0 !px-3 !py-2 text-xs">
            <Icon name="proxy" size={16} />
            Выдать доверенность
          </Link>
        }
      />

      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <strong>Демонстрация подписания.</strong> Клик по кнопке формирует мок-подпись с хешем
        бюллетеня; сервер проверяет её через `MockBallotSignatureVerifier`. Для юридически
        значимого голосования вместо мока подключается УКЭП (Госключ / ФНС).
      </div>

      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="card text-sm text-slate-500">Активных голосований нет.</p>}

      <div className="space-y-3">
        {data?.map((poll) => (
          <PollCard key={poll.id} poll={poll} userName={user?.fullName} canExport={canExport} reload={reload} />
        ))}
      </div>
    </div>
  );
}

function PollCard({
  poll,
  userName,
  canExport,
  reload,
}: {
  poll: Poll;
  userName?: string;
  canExport: boolean;
  reload: () => void;
}) {
  const spots = useApi<BallotSpot[]>(`/portal/polls/${poll.id}/ballot-spots`);
  const results = useApi<PollResultsView>(`/portal/polls/${poll.id}/results`);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [spotChoice, setSpotChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);

  const availableSpots = (questionId: string): BallotSpot[] =>
    (spots.data ?? []).filter(
      (spot) => !spot.votedQuestionIds.includes(questionId),
    );

  const buildVote = async (draft: VoteDraft): Promise<CastVoteDto> => {
    const query = new URLSearchParams({
      spotId: draft.spotId,
      questionId: draft.questionId,
      optionId: draft.optionId,
    });
    const ballot = await api<BallotPreview>(`/portal/polls/${poll.id}/ballot?${query}`);
    return {
      spotId: draft.spotId,
      questionId: draft.questionId,
      optionId: draft.optionId,
      ballotHash: ballot.hash,
      signerName: userName ?? null,
      ...mockSignature(ballot.hash, userName),
    };
  };

  const submit = async (drafts: VoteDraft[]) => {
    if (drafts.length === 0) {
      setErrorText('Нет доступных мест для голосования по выбранным вопросам');
      return;
    }
    setBusy(true);
    setMessage(null);
    setErrorText(null);
    try {
      const votes: CastVoteDto[] = [];
      for (const draft of drafts) votes.push(await buildVote(draft));
      await api(`/portal/polls/${poll.id}/votes/batch`, { method: 'POST', body: { votes } });
      setMessage(`Голосов принято: ${votes.length}. Подпись проверена мок-верификатором.`);
      spots.reload();
      results.reload();
      reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const voteOne = (questionId: string) => {
    const optionId = selected[questionId];
    const spotId = spotChoice[questionId] ?? availableSpots(questionId)[0]?.spotId;
    if (!optionId || !spotId) {
      setErrorText('Выберите вариант ответа и машино-место');
      return;
    }
    void submit([{ spotId, questionId, optionId }]);
  };

  const voteAll = () => {
    const drafts: VoteDraft[] = [];
    for (const question of poll.questions) {
      const optionId = selected[question.id];
      if (!optionId) continue;
      for (const spot of availableSpots(question.id)) {
        drafts.push({
          spotId: spot.spotId,
          questionId: question.id,
          optionId,
        });
      }
    }
    void submit(drafts);
  };

  const spotLabel = (spot: BallotSpot) =>
    `${spot.spotNumber}${spot.isMine ? '' : ` — по доверенности от ${spot.ownerName}`} (вес ${formatNumber(spot.weight)})`;

  return (
    <div className="card">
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

      {message && <div className="mt-3"><SuccessNote>{message}</SuccessNote></div>}
      {errorText && <div className="mt-3"><ErrorBox message={errorText} /></div>}
      {spots.loading && <Loading />}
      {spots.error && <ErrorBox message={spots.error} onRetry={spots.reload} />}

      {poll.status === 'ACTIVE' && (spots.data?.length ?? 0) > 0 && (
        <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50 p-3">
          <p className="text-xs font-semibold text-brand-800">Ваши места в этом собрании:</p>
          <p className="mt-1 text-xs text-brand-700">
            {spots.data?.map((spot) => spotLabel(spot)).join('; ')}
          </p>
        </div>
      )}

      {poll.questions.map((question) => {
        const options = availableSpots(question.id);
        return (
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
            {poll.status === 'ACTIVE' && options.length > 0 && (
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <select
                  className="input text-xs"
                  aria-label={`Место для вопроса ${question.text}`}
                  value={spotChoice[question.id] ?? options[0]?.spotId ?? ''}
                  onChange={(event) =>
                    setSpotChoice({ ...spotChoice, [question.id]: event.target.value })
                  }
                >
                  {options.map((spot) => (
                    <option key={spot.spotId} value={spot.spotId}>
                      {spotLabel(spot)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn shrink-0 !px-3 !py-2 text-xs"
                  disabled={!selected[question.id] || busy}
                  onClick={() => voteOne(question.id)}
                >
                  {busy ? 'Подписываем…' : 'Подписать и проголосовать'}
                </button>
              </div>
            )}
            {poll.status === 'ACTIVE' && options.length === 0 && (
              <p className="mt-2 text-xs text-emerald-700">Вы уже проголосовали этим местом по вопросу.</p>
            )}
          </div>
        );
      })}

      {poll.status === 'ACTIVE' && (
        <button
          type="button"
          className="btn-secondary mt-4 w-full text-xs"
          disabled={busy || (spots.data?.length ?? 0) === 0}
          onClick={voteAll}
        >
          Проголосовать сразу за все доступные места
        </button>
      )}

      <div className="mt-4">
        <button
          type="button"
          className="btn-secondary !px-3 !py-2 text-xs"
          onClick={() => setShowResults(!showResults)}
        >
          {showResults ? 'Скрыть итоги' : 'Показать итоги'}
        </button>
        {showResults && (
          <div className="mt-3 rounded-xl border border-slate-100 p-3">
            {results.loading && <Loading />}
            {results.error && <ErrorBox message={results.error} onRetry={results.reload} />}
            {results.data && (
              <>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 p-2">Всего: <b>{formatNumber(results.data.quorum.totalWeight)}</b></div>
                  <div className="rounded-lg bg-slate-50 p-2">Участвовало: <b>{formatNumber(results.data.quorum.votedWeight)}</b></div>
                  <div className="rounded-lg bg-slate-50 p-2">Явка: <b>{formatNumber(results.data.quorum.participationPercent)}%</b></div>
                  <div className={`rounded-lg p-2 ${results.data.quorum.reached ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                    Кворум: <b>{results.data.quorum.reached ? 'есть' : 'нет'}</b>
                  </div>
                </div>
                <div className="mt-3 space-y-3">
                  {results.data.questions.map((question) => (
                    <div key={question.id}>
                      <p className="text-xs font-semibold text-slate-700">{question.text}</p>
                      {question.options.map((option) => (
                        <div key={option.id} className="mt-1 flex justify-between rounded-lg bg-slate-50 px-2 py-1 text-xs">
                          <span>{option.text}</span>
                          <span>
                            {formatNumber(option.weight)} {results.data?.quorum.unit === 'm2' ? 'м²' : 'мест'} · {formatNumber(option.percent)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <MyVotingHistory pollId={poll.id} hasVoted={poll.hasVoted ?? false} />
      <EvidenceActions pollId={poll.id} canSwitch={canExport} />
    </div>
  );
}
