import { useState } from 'react';
import type { MemberEvidencePackage } from '@gsk/shared';
import { ErrorBox, Loading, formatDate } from './ui';
import { useApi } from '../hooks/useApi';

/** Свернутая история голосования пайщика — без скачивания архива. */
export function MyVotingHistory({ pollId, hasVoted }: { pollId: string; hasVoted: boolean }) {
  const [open, setOpen] = useState(false);
  const { data, error, loading, reload } = useApi<MemberEvidencePackage>(
    open ? `/portal/polls/${pollId}/my-evidence` : null,
  );

  return (
    <details
      className="mt-3 rounded-xl border border-slate-200"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700">
        Моя история голосования
        {hasVoted && (
          <span className="badge bg-emerald-100 text-emerald-800">вы уже проголосовали</span>
        )}
      </summary>
      {open && (
        <div className="border-t border-slate-100 px-3 py-3">
          {loading && <Loading />}
          {error && <ErrorBox message={error} onRetry={reload} />}
          {data && (
            <>
              <p className="text-xs text-slate-500">
                Кворум: {data.quorum.votedWeight} из {data.quorum.totalWeight} (
                {data.quorum.reached ? 'достигнут' : 'не достигнут'}), порог{' '}
                {data.quorum.quorumPercent}%.
              </p>
              {data.myBallots.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Вы не принимали участие в этом голосовании.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="py-1 pr-2">Вопрос</th>
                        <th className="py-1 pr-2">Вариант</th>
                        <th className="py-1 pr-2">Место</th>
                        <th className="py-1 pr-2">Вес</th>
                        <th className="py-1">Дата</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.myBallots.map((ballot) => (
                        <tr key={ballot.voteId} className="border-t border-slate-100">
                          <td className="py-2 pr-2">{ballot.questionText}</td>
                          <td className="py-2 pr-2 font-semibold text-brand-700">{ballot.optionText}</td>
                          <td className="py-2 pr-2">№ {ballot.spotNumber}</td>
                          <td className="py-2 pr-2">{ballot.weight}</td>
                          <td className="py-2">{formatDate(ballot.votedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-[11px] text-amber-700">{data.disclaimer}</p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
