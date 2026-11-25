import { useState } from 'react';
import type { FormEvent } from 'react';
import { UserRole } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MeetingEvidenceActions } from '../components/MeetingEvidenceActions';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { BoardMeeting } from '../types';

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const statusLabels: Record<string, string> = {
  SCHEDULING: 'Согласование',
  SCHEDULED: 'Назначено',
  HELD: 'Состоялось',
  CANCELLED: 'Отменено',
};

export function MeetingsPage() {
  const { user } = useAuth();
  const meetings = useApi<BoardMeeting[]>('/board-meetings');
  const [createOpen, setCreateOpen] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const canConvene =
    user?.role === UserRole.CHAIRMAN || user?.role === UserRole.BOARD_MEMBER;

  const perform = async (key: string, path: string, body: unknown) => {
    setBusy(key);
    setErrorText(null);
    try {
      await api(path, { method: 'POST', body });
      meetings.reload();
    } catch (err) {
      setErrorText(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const proposedAt = String(data.get('proposedAt') ?? '');
    void perform('create', '/board-meetings', {
      title: String(data.get('title') ?? ''),
      agenda: String(data.get('agenda') ?? ''),
      proposedAt: proposedAt ? new Date(proposedAt).toISOString() : null,
    }).then(() => setCreateOpen(false));
  };

  const respond = (meeting: BoardMeeting, type: 'CONFIRM' | 'PROPOSE_DATE', proposedAt?: string) =>
    perform(`response-${meeting.id}`, `/board-meetings/${meeting.id}/responses`, {
      type,
      proposedAt: proposedAt ? new Date(proposedAt).toISOString() : null,
      comment: null,
    });

  const schedule = (event: FormEvent<HTMLFormElement>, meeting: BoardMeeting) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void perform(`schedule-${meeting.id}`, `/board-meetings/${meeting.id}/schedule`, {
      scheduledAt: new Date(String(data.get('scheduledAt'))).toISOString(),
      place: String(data.get('place') ?? ''),
    });
  };

  return (
    <div>
      <PageHeader
        title="Заседания правления"
        subtitle="Созыв, согласование даты и фиксация места проведения"
        action={
          canConvene && (
            <button type="button" className="btn" onClick={() => setCreateOpen(!createOpen)}>
              {createOpen ? 'Закрыть' : 'Созвать заседание'}
            </button>
          )
        }
      />

      {errorText && <div className="mb-4"><ErrorBox message={errorText} /></div>}
      <p className="mb-4 text-xs text-slate-500">
        Созвать заседание может председатель или член правления. Остальные участники
        подтверждают участие или предлагают другую дату. После согласования инициатор фиксирует
        время и место — данные попадают в пакет доказательств.
      </p>

      {createOpen && canConvene && (
        <form onSubmit={create} className="card mb-4 space-y-3">
          <div>
            <label className="label" htmlFor="meeting-title">Тема заседания</label>
            <input id="meeting-title" name="title" className="input" required minLength={3} />
          </div>
          <div>
            <label className="label" htmlFor="meeting-agenda">Повестка</label>
            <textarea id="meeting-agenda" name="agenda" className="input min-h-24" required minLength={5} />
          </div>
          <div>
            <label className="label" htmlFor="meeting-proposed">Предложенная дата и время</label>
            <input id="meeting-proposed" name="proposedAt" type="datetime-local" className="input" />
          </div>
          <button type="submit" className="btn w-full" disabled={busy === 'create'}>
            {busy === 'create' ? 'Создаём…' : 'Созвать'}
          </button>
        </form>
      )}

      {meetings.loading && <Loading />}
      {meetings.error && <ErrorBox message={meetings.error} onRetry={meetings.reload} />}
      {meetings.data?.length === 0 && <EmptyState>Заседаний пока нет.</EmptyState>}

      <div className="space-y-3">
        {meetings.data?.map((meeting) => {
          const myResponse = meeting.responses.find((item) => item.userId === user?.id);
          const allAnswered = meeting.responses.length >= meeting.participants.length;
          const isConvener = meeting.createdById === user?.id;
          const proposedDates = meeting.responses
            .filter((item) => item.proposedAt)
            .map((item) => item.proposedAt as string);
          const firstOption = meeting.proposedAt ?? proposedDates[0];

          return (
            <div key={meeting.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{meeting.title}</p>
                  <p className="mt-1 text-sm text-slate-600">{meeting.agenda}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Инициатор: {meeting.createdBy.fullName} · создано {formatDate(meeting.createdAt)}
                  </p>
                </div>
                <span className="badge bg-slate-100 text-slate-700">
                  {statusLabels[meeting.status] ?? meeting.status}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {meeting.proposedAt && (
                  <span className="badge bg-brand-50 text-brand-700">
                    предложено: {formatDate(meeting.proposedAt)}
                  </span>
                )}
                {meeting.scheduledAt && (
                  <span className="badge bg-emerald-100 text-emerald-800">
                    {formatDate(meeting.scheduledAt)} · {meeting.place}
                  </span>
                )}
                <span className="badge bg-slate-100 text-slate-600">
                  ответили {meeting.responses.length}/{meeting.participants.length}
                </span>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-slate-500">Участники</p>
                <div className="space-y-1">
                  {meeting.participants.map((participant) => {
                    const response = meeting.responses.find((item) => item.userId === participant.userId);
                    return (
                      <div key={participant.userId} className="flex justify-between gap-2 text-sm">
                        <span>{participant.user.fullName}</span>
                        <span className="text-xs text-slate-500">
                          {response
                            ? response.type === 'CONFIRM'
                              ? 'подтвердил'
                              : `предложил ${formatDate(response.proposedAt)}`
                            : 'ожидаем ответа'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {meeting.status === 'SCHEDULING' && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className="btn-secondary !px-3 !py-2 text-xs"
                    disabled={busy === `response-${meeting.id}`}
                    onClick={() => void respond(meeting, 'CONFIRM')}
                  >
                    {myResponse?.type === 'CONFIRM' ? 'Вы подтвердили' : 'Подтвердить участие'}
                  </button>
                  <input
                    type="datetime-local"
                    aria-label="Предложить другую дату"
                    className="input max-w-56 !py-2 text-xs"
                    defaultValue={toLocalInput(meeting.proposedAt)}
                    id={`proposal-${meeting.id}`}
                  />
                  <button
                    type="button"
                    className="btn-secondary !px-3 !py-2 text-xs"
                    disabled={busy === `response-${meeting.id}`}
                    onClick={() => {
                      const input = document.getElementById(`proposal-${meeting.id}`) as HTMLInputElement;
                      if (input?.value) void respond(meeting, 'PROPOSE_DATE', input.value);
                    }}
                  >
                    Предложить дату
                  </button>
                </div>
              )}

              {meeting.status === 'SCHEDULING' && allAnswered && isConvener && (
                <form onSubmit={(event) => schedule(event, meeting)} className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-600">Зафиксировать дату и место</p>
                  {proposedDates.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Предложенные даты: {proposedDates.map((date) => formatDate(date)).join(', ')}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <input
                      name="scheduledAt"
                      type="datetime-local"
                      className="input max-w-56 !py-2 text-xs"
                      defaultValue={toLocalInput(firstOption)}
                      required
                    />
                    <input name="place" className="input flex-1 !py-2 text-xs" placeholder="Место проведения" required minLength={2} />
                    <button type="submit" className="btn !px-3 !py-2 text-xs" disabled={busy === `schedule-${meeting.id}`}>
                      Сохранить
                    </button>
                  </div>
                </form>
              )}

              {meeting.status === 'SCHEDULED' && isConvener && (
                <button
                  type="button"
                  className="btn-secondary mt-3 !px-3 !py-2 text-xs"
                  onClick={() => void perform(`hold-${meeting.id}`, `/board-meetings/${meeting.id}/hold`, {})}
                >
                  Отметить как состоявшееся
                </button>
              )}

              {(meeting.status === 'SCHEDULED' || meeting.status === 'HELD') && (
                <MeetingEvidenceActions meetingId={meeting.id} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
