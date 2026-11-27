import { useState, type FormEvent } from 'react';
import {
  QUICK_OPTIONS,
  VoterScope,
  type PollAdminView,
  type PollResultsView,
} from '@gsk/shared';
import { api, apiBlob, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { Icon } from '../components/Icon';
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

interface QuestionDraft {
  text: string;
  options: string[];
}

const emptyQuestion = (): QuestionDraft => ({ text: '', options: [...QUICK_OPTIONS] });

function localDateTime(date: Date): string {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

async function download(path: string, fileName: string): Promise<void> {
  const blob = await apiBlob(path);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function AdminPollsPage() {
  const polls = useApi<PollAdminView[]>('/admin/polls');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<string>(VoterScope.ALL_OWNERS);
  const [quorum, setQuorum] = useState('50.01');
  const [startsAt, setStartsAt] = useState(() => localDateTime(new Date()));
  const [endsAt, setEndsAt] = useState(() => localDateTime(new Date(Date.now() + 7 * 864e5)));
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api('/admin/polls', {
        method: 'POST',
        body: {
          title: title.trim(),
          description: description.trim() || null,
          voterScope: scope,
          quorumPercent: Number(quorum),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          questions: questions
            .filter((question) => question.text.trim())
            .map((question) => ({
              text: question.text.trim(),
              options: question.options.map((option) => option.trim()).filter(Boolean),
            })),
        },
      });
      setTitle('');
      setDescription('');
      setQuestions([emptyQuestion()]);
      setCreating(false);
      setNotice('Черновик собрания создан. Добавьте вопросы и откройте голосование.');
      polls.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <AdminSectionNav />
      <PageHeader
        title="Голосования по 338-ФЗ"
        subtitle="Создание собраний, повестка, кворум и экспорт протоколов"
        action={
          <div className="flex shrink-0 items-center gap-2">
            <AdminBackButton />
            <button type="button" className="btn !px-3 !py-2 text-xs" onClick={() => setCreating(!creating)}>
              <Icon name={creating ? 'close' : 'plus'} size={16} />
              {creating ? 'Закрыть' : 'Новое собрание'}
            </button>
          </div>
        }
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}

      {creating && (
        <form onSubmit={(event) => void create(event)} className="card mb-4">
          <h2 className="text-base font-bold text-slate-900">Новое собрание</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input
              className="input text-base sm:col-span-2"
              placeholder="Заголовок собрания"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <input
              className="input text-base sm:col-span-2"
              placeholder="Описание (необязательно)"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <select className="input text-base" value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value={VoterScope.ALL_OWNERS}>Все собственники (общее имущество, смета)</option>
              <option value={VoterScope.MEMBERS_ONLY}>Только члены ГСК (внутренние вопросы)</option>
            </select>
            <label className="block">
              <span className="label">Порог кворума, %</span>
              <input
                className="input text-base"
                inputMode="decimal"
                value={quorum}
                onChange={(event) => setQuorum(event.target.value)}
              />
            </label>
            <label className="block">
              <span className="label">Начало</span>
              <input
                type="datetime-local"
                className="input text-base"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
              />
            </label>
            <label className="block">
              <span className="label">Окончание</span>
              <input
                type="datetime-local"
                className="input text-base"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
              />
            </label>
          </div>

          <h3 className="mt-4 text-sm font-bold text-slate-800">Повестка дня</h3>
          <div className="mt-2 space-y-3">
            {questions.map((question, index) => (
              <div key={index} className="rounded-xl border border-slate-100 p-3">
                <input
                  className="input text-base"
                  placeholder={`Вопрос ${index + 1}`}
                  value={question.text}
                  onChange={(event) =>
                    setQuestions((current) =>
                      current.map((item, i) =>
                        i === index ? { ...item, text: event.target.value } : item,
                      ),
                    )
                  }
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {question.options.map((option, optionIndex) => (
                    <input
                      key={optionIndex}
                      className="input !w-32 text-xs"
                      value={option}
                      onChange={(event) =>
                        setQuestions((current) =>
                          current.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  options: item.options.map((value, j) =>
                                    j === optionIndex ? event.target.value : value,
                                  ),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-secondary mt-2 !px-2 !py-1 text-[11px]"
                  onClick={() =>
                    setQuestions((current) =>
                      current.map((item, i) =>
                        i === index ? { ...item, options: [...item.options, 'Новый вариант'] } : item,
                      ),
                    )
                  }
                >
                  <Icon name="plus" size={12} />
                  Вариант
                </button>
                {questions.length > 1 && (
                  <button
                    type="button"
                    className="btn-secondary ml-2 mt-2 !px-2 !py-1 text-[11px]"
                    onClick={() => setQuestions((current) => current.filter((_, i) => i !== index))}
                  >
                    Удалить вопрос
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
              onClick={() => setQuestions((current) => [...current, emptyQuestion()])}
            >
              <Icon name="plus" size={14} />
              Добавить вопрос
            </button>
          </div>
          <button type="submit" className="btn mt-4 w-full sm:w-auto" disabled={busy}>
            Создать черновик
          </button>
        </form>
      )}

      {polls.loading && <Loading />}
      {polls.error && <ErrorBox message={polls.error} onRetry={polls.reload} />}
      {polls.data?.length === 0 && <p className="card text-sm text-slate-500">Собраний пока нет.</p>}
      <div className="space-y-3">
        {polls.data?.map((poll) => (
          <PollAdminCard key={poll.id} poll={poll} reload={polls.reload} onError={setError} onNotice={setNotice} />
        ))}
      </div>
    </div>
  );
}

function PollAdminCard({
  poll,
  reload,
  onError,
  onNotice,
}: {
  poll: PollAdminView;
  reload: () => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [questionText, setQuestionText] = useState('');
  const results = useApi<PollResultsView>(expanded ? `/admin/polls/${poll.id}/results` : null);

  const changeStatus = async (status: 'ACTIVE' | 'CLOSED') => {
    setBusy(true);
    onError('');
    try {
      await api(`/admin/polls/${poll.id}/status`, { method: 'POST', body: { status } });
      onNotice(status === 'ACTIVE' ? 'Голосование открыто.' : 'Голосование закрыто.');
      reload();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const addQuestion = async () => {
    if (questionText.trim().length < 3) return;
    setBusy(true);
    onError('');
    try {
      await api(`/admin/polls/${poll.id}/questions`, {
        method: 'POST',
        body: { text: questionText.trim(), options: [...QUICK_OPTIONS] },
      });
      setQuestionText('');
      onNotice('Вопрос добавлен в повестку.');
      reload();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const exportFile = async (path: string, fileName: string) => {
    setBusy(true);
    onError('');
    try {
      await download(`/admin/polls/${poll.id}${path}`, fileName);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-slate-900">{poll.title}</p>
          <p className="mt-1 text-xs text-slate-500">
            {poll.description || 'Без описания'} · {formatDate(poll.startsAt)} — {formatDate(poll.endsAt)}
          </p>
        </div>
        <StatusBadge status={poll.status} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="badge bg-brand-50 text-brand-700">
          {poll.voterScope === 'MEMBERS_ONLY' ? 'Только члены ГСК' : 'Все собственники'}
        </span>
        <span className="badge bg-slate-100 text-slate-600">Кворум {poll.quorumPercent}%</span>
        <span className="badge bg-slate-100 text-slate-600">
          Вопросов: {poll.questions.length}
        </span>
      </div>

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">Повестка дня</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          {poll.questions.map((question) => (
            <li key={question.id}>
              {question.text}
              <span className="ml-1 text-xs text-slate-400">({question.options.map((o) => o.text).join(', ')})</span>
            </li>
          ))}
        </ol>
        {poll.status === 'DRAFT' && (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              className="input text-base"
              placeholder="Дополнительный вопрос"
              value={questionText}
              onChange={(event) => setQuestionText(event.target.value)}
            />
            <button type="button" className="btn-secondary shrink-0 text-xs" disabled={busy} onClick={() => void addQuestion()}>
              Добавить
            </button>
          </div>
        )}
      </details>

      <div className="mt-3 flex flex-wrap gap-2">
        {poll.status === 'DRAFT' && (
          <button type="button" className="btn !px-2.5 !py-1.5 text-[11px]" disabled={busy} onClick={() => void changeStatus('ACTIVE')}>
            Открыть голосование
          </button>
        )}
        {poll.status === 'ACTIVE' && (
          <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-[11px]" disabled={busy} onClick={() => void changeStatus('CLOSED')}>
            Закрыть собрание
          </button>
        )}
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Скрыть итоги' : 'Итоги'}
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy}
          onClick={() => void exportFile('/export.xlsx', `resheniya_${poll.id.slice(0, 8)}.xlsx`)}
        >
          <Icon name="download" size={14} />
          Реестр решений (Excel)
        </button>
        <button
          type="button"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
          disabled={busy}
          onClick={() => void exportFile('/protocol.pdf', `protocol_${poll.id.slice(0, 8)}.pdf`)}
        >
          <Icon name="download" size={14} />
          Проект протокола (PDF)
        </button>
      </div>

      {expanded && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {results.loading && <Loading />}
          {results.error && <ErrorBox message={results.error} onRetry={results.reload} />}
          {results.data && (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-slate-50 p-2">Всего голосов: <b>{formatNumber(results.data.quorum.totalWeight)}</b></div>
                <div className="rounded-lg bg-slate-50 p-2">Участвовало: <b>{formatNumber(results.data.quorum.votedWeight)}</b></div>
                <div className="rounded-lg bg-slate-50 p-2">Явка: <b>{formatNumber(results.data.quorum.participationPercent)}%</b></div>
                <div className={`rounded-lg p-2 ${results.data.quorum.reached ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                  Кворум: <b>{results.data.quorum.reached ? 'есть' : 'нет'}</b>
                </div>
              </div>
              <div className="mt-3 space-y-3">
                {results.data.questions.map((question) => (
                  <div key={question.id}>
                    <p className="text-sm font-semibold text-slate-800">{question.text}</p>
                    <div className="mt-1 space-y-1">
                      {question.options.map((option) => (
                        <div key={option.id} className="flex justify-between rounded-lg bg-slate-50 px-2 py-1 text-xs">
                          <span>{option.text}</span>
                          <span>
                            {formatNumber(option.weight)} {results.data?.quorum.unit === 'm2' ? 'м²' : 'мест'} ·{' '}
                            {formatNumber(option.percent)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
