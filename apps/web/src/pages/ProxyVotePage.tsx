import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ProxyVoteAccess } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { DEMO_MODE } from '../api/demo/flag';
import { LegalLinks } from '../components/LegalLinks';
import { ErrorBox, formatDate, Loading, PageHeader, StatusBadge, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';

export function ProxyVotePage() {
  const { token = '' } = useParams<{ token: string }>();
  const access = useApi<ProxyVoteAccess>(`/proxy-vote/${token}`);
  const [spotByPoll, setSpotByPoll] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answerKey = (questionId: string) => questionId;

  const submit = async (pollId: string) => {
    const spotId = spotByPoll[pollId] ?? access.data?.spots[0]?.spotId;
    const poll = access.data?.polls.find((item) => item.id === pollId);
    if (!poll || !spotId) {
      setError('Выберите машино-место для голосования');
      return;
    }
    const votedKeys = new Set(
      poll.voted.filter((vote) => vote.spotId === spotId).map((vote) => vote.questionId),
    );
    const pending = poll.questions.filter(
      (question) => answers[answerKey(question.id)] && !votedKeys.has(question.id),
    );
    if (pending.length === 0) {
      setError('Выберите хотя бы один вариант ответа');
      return;
    }
    setBusy(pollId);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ count: number; message: string }>(
        `/proxy-vote/${token}/polls/${pollId}/vote`,
        {
          method: 'POST',
          token: null,
          body: {
            answers: pending.map((question) => ({
              spotId,
              questionId: question.id,
              optionId: answers[answerKey(question.id)],
            })),
          },
        },
      );
      setNotice(`${result.message} Учтено голосов: ${result.count}.`);
      access.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Голосование по доверенности"
        subtitle="Гостевой доступ — только вопросы собрания, без финансовых и личных данных"
        action={
          <Link to="/login" className="btn-secondary shrink-0 !px-3 !py-2 text-xs">
            ← На страницу входа
          </Link>
        }
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}
      {access.loading && <Loading />}

      {access.data && (
        <>
          <div className="card mb-4 border-brand-200 bg-brand-50">
            <p className="text-xs text-brand-700">Вы голосуете по доверенности от имени</p>
            <p className="mt-1 text-lg font-bold text-brand-900">{access.data.principalName}</p>
            <p className="mt-1 text-xs text-brand-700">
              Машино-места: {access.data.spots.map((spot) => `${spot.number} (${spot.weight})`).join(', ')}
            </p>
          </div>

          {access.data.polls.length === 0 && (
            <p className="card text-sm text-slate-500">Сейчас нет активных голосований.</p>
          )}

          {access.data.polls.map((poll) => {
            const spotId = spotByPoll[poll.id] ?? access.data?.spots[0]?.spotId ?? '';
            const votedForSpot = poll.voted.filter((vote) => vote.spotId === spotId);
            return (
              <div key={poll.id} className="card mb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{poll.title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {poll.description} · до {formatDate(poll.endsAt)} · кворум {poll.quorumPercent}%
                    </p>
                  </div>
                  <StatusBadge status={poll.status} />
                </div>

                <label className="label mt-3" htmlFor={`spot-${poll.id}`}>
                  Голосовать за место
                </label>
                <select
                  id={`spot-${poll.id}`}
                  className="input text-base"
                  value={spotId}
                  onChange={(event) =>
                    setSpotByPoll({ ...spotByPoll, [poll.id]: event.target.value })
                  }
                >
                  {access.data?.spots.map((spot) => (
                    <option key={spot.spotId} value={spot.spotId}>
                      {spot.number} · {spot.areaSqm} м²
                    </option>
                  ))}
                </select>

                <div className="mt-3 space-y-3">
                  {poll.questions.map((question) => {
                    const alreadyVoted = votedForSpot.some((vote) => vote.questionId === question.id);
                    return (
                      <div key={question.id}>
                        <p className="text-sm font-semibold text-slate-800">{question.text}</p>
                        {alreadyVoted ? (
                          <p className="mt-1 text-xs text-emerald-700">
                            Голос по данному месту уже подан представителем или собственником.
                          </p>
                        ) : (
                          <div className="mt-2 space-y-1">
                            {question.options.map((option) => (
                              <label
                                key={option.id}
                                className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600"
                              >
                                <input
                                  type="radio"
                                  name={question.id}
                                  checked={answers[answerKey(question.id)] === option.id}
                                  onChange={() =>
                                    setAnswers({ ...answers, [answerKey(question.id)]: option.id })
                                  }
                                  className="accent-brand-600"
                                />
                                {option.text}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="btn mt-4 w-full"
                  disabled={busy === poll.id}
                  onClick={() => void submit(poll.id)}
                >
                  {busy === poll.id ? 'Отправляем…' : 'Отправить голос'}
                </button>
              </div>
            );
          })}
        </>
      )}
      {DEMO_MODE && (
        <footer className="py-8">
          <LegalLinks />
        </footer>
      )}
    </div>
  );
}
