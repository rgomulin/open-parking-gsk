import { useState } from 'react';
import type { FormEvent } from 'react';
import { UserRole } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MeetingEvidenceActions } from '../components/MeetingEvidenceActions';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { BoardMeeting, RegistryUser } from '../types';

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const statusLabels: Record<string, string> = {
  SCHEDULING: 'Согласование',
  AGREED: 'Согласовано — ждёт дату и место',
  SCHEDULED: 'Назначено',
  HELD: 'Состоялось',
  CANCELLED: 'Отменено',
};

export function MeetingsPage() {
  const { user } = useAuth();
  const meetings = useApi<BoardMeeting[]>('/board-meetings');
  const users = useApi<RegistryUser[]>('/users');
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
    const data = new FormData(event.currentTarget);
    const proposedAt = String(data.get('proposedAt') ?? '');
    void perform('create', '/board-meetings', {
      title: String(data.get('title') ?? ''),
      agenda: String(data.get('agenda') ?? ''),
      proposedAt: proposedAt ? new Date(proposedAt).toISOString() : null,
    }).then(() => setCreateOpen(false));
  };

  const respond = (
    meeting: BoardMeeting,
    type: 'CONFIRM' | 'PROPOSE_DATE',
    agreedToAt?: string | null,
    proposedAt?: string,
  ) =>
    perform(`response-${meeting.id}`, `/board-meetings/${meeting.id}/responses`, {
      type,
      agreedToAt: agreedToAt ? new Date(agreedToAt).toISOString() : null,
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

  const appointSecretary = (meeting: BoardMeeting, userId: string) =>
    perform(`secretary-${meeting.id}`, `/board-meetings/${meeting.id}/secretary`, { userId });

  const uploadDocument = (event: FormEvent<HTMLFormElement>, meeting: BoardMeeting) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void perform(`doc-${meeting.id}`, `/board-meetings/${meeting.id}/documents`, {
      title: String(data.get('title') ?? ''),
      fileUrl: String(data.get('fileUrl') ?? ''),
    });
  };

  return (
    <div>
      <PageHeader
        title="Заседания правления"
        subtitle="Созыв, согласование даты, секретарь и документы заседания"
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
        Созвать заседание может председатель или член правления. Участник подтверждает
        согласованную дату или предлагает свою. Когда все согласны, заседание переходит в статус
        «Согласовано» и инициатор фиксирует дату и место.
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
          const isParticipant = meeting.participants.some((item) => item.userId === user?.id);
          const isConvener = meeting.createdById === user?.id;
          const isChairman = user?.role === UserRole.CHAIRMAN;
          const canAppoint = isChairman || isConvener;
          const canUpload = meeting.secretaryId === user?.id && meeting.status === 'HELD';
          const candidate = meeting.currentCandidateAt ?? meeting.consensusDate;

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
                <span className="badge bg-brand-50 text-brand-700">
                  ответили {meeting.respondedCount}/{meeting.participantCount}
                </span>
                <span className="badge bg-emerald-100 text-emerald-800">
                  согласились {meeting.agreedCount}/{meeting.participantCount}
                </span>
                {candidate && (
                  <span className="badge bg-slate-100 text-slate-700">
                    дата: {formatDate(candidate)}
                  </span>
                )}
                {meeting.scheduledAt && (
                  <span className="badge bg-emerald-100 text-emerald-800">
                    {formatDate(meeting.scheduledAt)} · {meeting.place}
                  </span>
                )}
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-slate-500">Участники и ответы</p>
                <div className="space-y-1">
                  {meeting.participants.map((participant) => {
                    const response = meeting.responses.find((item) => item.userId === participant.userId);
                    const agreed = response?.type === 'CONFIRM';
                    return (
                      <div key={participant.userId} className="flex justify-between gap-2 text-sm">
                        <span>{participant.user.fullName}</span>
                        <span className={`text-xs ${agreed ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {!response
                            ? 'ожидаем ответа'
                            : agreed
                              ? `согласен${response.agreedToAt ? ` на ${formatDate(response.agreedToAt)}` : ''}`
                              : `предложил ${formatDate(response.proposedAt)}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {meeting.status === 'SCHEDULING' && isParticipant && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className="btn !px-3 !py-2 text-xs"
                    disabled={busy === `response-${meeting.id}` || !candidate}
                    onClick={() => void respond(meeting, 'CONFIRM', candidate)}
                  >
                    {myResponse?.type === 'CONFIRM'
                      ? 'Вы согласны — подтвердить ещё раз'
                      : `Согласиться${candidate ? ` на ${formatDate(candidate)}` : ''}`}
                  </button>
                  <input
                    type="datetime-local"
                    aria-label="Предложить другую дату"
                    className="input max-w-56 !py-2 text-xs"
                    defaultValue={toLocalInput(candidate)}
                    id={`proposal-${meeting.id}`}
                  />
                  <button
                    type="button"
                    className="btn-secondary !px-3 !py-2 text-xs"
                    disabled={busy === `response-${meeting.id}`}
                    onClick={() => {
                      const input = document.getElementById(`proposal-${meeting.id}`) as HTMLInputElement;
                      if (input?.value) void respond(meeting, 'PROPOSE_DATE', null, input.value);
                    }}
                  >
                    Предложить дату
                  </button>
                </div>
              )}

              {meeting.status === 'AGREED' && isConvener && (
                <form onSubmit={(event) => schedule(event, meeting)} className="mt-3 space-y-2 rounded-xl bg-emerald-50 p-3">
                  <p className="text-xs font-semibold text-emerald-800">
                    Дата согласована — зафиксируйте время и место
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      name="scheduledAt"
                      type="datetime-local"
                      className="input max-w-56 !py-2 text-xs"
                      defaultValue={toLocalInput(meeting.consensusDate)}
                      required
                    />
                    <input name="place" className="input flex-1 !py-2 text-xs" placeholder="Место проведения" required minLength={2} />
                    <button type="submit" className="btn !px-3 !py-2 text-xs" disabled={busy === `schedule-${meeting.id}`}>
                      Зафиксировать
                    </button>
                  </div>
                </form>
              )}

              {(meeting.status === 'AGREED' || meeting.status === 'SCHEDULED' || meeting.status === 'HELD') && canAppoint && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                  <div className="min-w-48 flex-1">
                    <label className="label" htmlFor={`secretary-${meeting.id}`}>Секретарь заседания</label>
                    <select
                      id={`secretary-${meeting.id}`}
                      className="input"
                      value={meeting.secretaryId ?? ''}
                      onChange={(event) => void appointSecretary(meeting, event.target.value)}
                    >
                      <option value="">Не назначен</option>
                      {users.data?.map((item) => (
                        <option key={item.id} value={item.id}>{item.fullName}</option>
                      ))}
                    </select>
                  </div>
                  {meeting.secretary && (
                    <span className="pb-2.5 text-xs text-slate-600">Назначен: {meeting.secretary.fullName}</span>
                  )}
                </div>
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

              {canUpload && (
                <form onSubmit={(event) => uploadDocument(event, meeting)} className="mt-3 space-y-2 rounded-xl bg-amber-50 p-3">
                  <p className="text-xs font-semibold text-amber-800">Вы назначены секретарём — загрузите протокол и сканы</p>
                  <div className="flex flex-wrap gap-2">
                    <input name="title" className="input flex-1 !py-2 text-xs" placeholder="Название документа" required minLength={2} />
                    <input name="fileUrl" className="input flex-1 !py-2 text-xs" placeholder="Ссылка на файл (s3://...)" required minLength={3} />
                    <button type="submit" className="btn !px-3 !py-2 text-xs" disabled={busy === `doc-${meeting.id}`}>
                      Добавить
                    </button>
                  </div>
                </form>
              )}

              {meeting.documents.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="mb-1 text-xs font-semibold text-slate-500">Документы заседания</p>
                  {meeting.documents.map((document) => (
                    <div key={document.id} className="flex justify-between gap-2 text-xs text-slate-600">
                      <span>{document.title} · {document.uploadedBy.fullName}</span>
                      <span className="truncate font-mono">{document.fileUrl}</span>
                    </div>
                  ))}
                </div>
              )}

              {(meeting.status === 'AGREED' || meeting.status === 'SCHEDULED' || meeting.status === 'HELD') && (
                <MeetingEvidenceActions meetingId={meeting.id} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
