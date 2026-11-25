import { ErrorBox, formatDate, Loading, PageHeader, StatusBadge } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Poll } from '../types';

export function PollsPage() {
  const { data, error, loading, reload } = useApi<Poll[]>('/portal/polls');

  return (
    <div>
      <PageHeader
        title="Голосования"
        subtitle="Общие собрания по 338-ФЗ: учитываются площадь или количество мест"
      />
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
              <span className="badge bg-slate-100 text-slate-600">
                Кворум {poll.quorumPercent}%
              </span>
              <span className="badge bg-slate-100 text-slate-600">
                до {formatDate(poll.endsAt)}
              </span>
              <span className="badge bg-slate-100 text-slate-600">
                голосов: {poll._count.votes}
              </span>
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
                      <input type="radio" name={question.id} disabled className="accent-brand-600" />
                      {option.text}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <p className="mt-3 text-xs text-slate-400">
              Подача голоса и голосование по доверенности появятся в следующем спринте.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
