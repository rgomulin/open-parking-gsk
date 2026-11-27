import { useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  normalizePlateNumber,
  VEHICLE_BLOCK_REASONS,
  VEHICLE_MESSAGE_MAX_LENGTH,
} from '@gsk/shared';
import type { NotifyBlockResult } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { EmptyState, ErrorBox, Loading, PageHeader } from '../components/ui';
import { Icon } from '../components/Icon';
import { useApi } from '../hooks/useApi';
import type { Vehicle } from '../types';

const reasonLabels: Record<string, string> = {
  BLOCK_EXIT: 'Перекрыл выезд',
  ALARM: 'Сработала сигнализация',
  WINDOW_LIGHTS: 'Открыто окно / горят фары',
  FREE_TEXT: 'Своё сообщение',
};

export function VehiclesPage() {
  const vehicles = useApi<Vehicle[]>('/portal/vehicles');
  const [searchParams, setSearchParams] = useSearchParams();
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notifyOpen, setNotifyOpen] = useState(searchParams.get('notify') === '1');
  const [blockPlate, setBlockPlate] = useState('');
  const [reason, setReason] = useState<string>(VEHICLE_BLOCK_REASONS[0]);
  const [freeText, setFreeText] = useState('');
  const [replyRequested, setReplyRequested] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [result, setResult] = useState<NotifyBlockResult | null>(null);

  const normalize = () => setPlate((current) => normalizePlateNumber(current));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const canonical = normalizePlateNumber(plate);
      await api('/portal/vehicles', {
        method: 'POST',
        body: { plateNumber: canonical, model: model || null },
      });
      setPlate('');
      setModel('');
      vehicles.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (vehicle: Vehicle) => {
    try {
      await api(`/portal/vehicles/${vehicle.id}`, { method: 'DELETE' });
      vehicles.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const openNotify = () => {
    setResult(null);
    setBlockError(null);
    setNotifyOpen(true);
    setSearchParams({ notify: '1' });
  };

  const closeNotify = () => {
    setNotifyOpen(false);
    setSearchParams({});
  };

  const notify = async (event: FormEvent) => {
    event.preventDefault();
    setBlockBusy(true);
    setBlockError(null);
    setResult(null);
    try {
      const response = await api<NotifyBlockResult>('/portal/vehicles/notify-block', {
        method: 'POST',
        body: {
          plateNumber: normalizePlateNumber(blockPlate),
          reason,
          message: reason === 'FREE_TEXT' ? freeText : freeText || undefined,
          replyRequested,
          senderName: replyRequested ? senderName : undefined,
          senderPhone: replyRequested ? senderPhone : undefined,
        },
      });
      // В ответе только нейтральный статус — никаких данных о владельце.
      setResult(response);
      setFreeText('');
      setReplyRequested(false);
      setSenderName('');
      setSenderPhone('');
    } catch (err) {
      setBlockError(errorMessage(err));
    } finally {
      setBlockBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Мои автомобили" subtitle="Госномера для экстренной связи" />

      <div className="mb-5 rounded-2xl border-2 border-rose-200 bg-rose-50 p-4">
        <p className="text-sm font-semibold text-rose-900">Нужна срочная связь с владельцем?</p>
        <p className="mt-1 text-xs text-rose-700">
          Сообщим владельцу по его госномеру, не раскрывая его данные. Ваши данные для обратной
          связи можете указать по желанию.
        </p>
        <button
          type="button"
          onClick={openNotify}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-4 text-base font-bold text-white shadow-sm active:bg-rose-700"
        >
          <Icon name="bell" size={22} />
          Мешает выехать / Сработала сигнализация / Сообщение водителю
        </button>
      </div>

      <form onSubmit={(event) => void add(event)} className="card mb-4 space-y-3">
        <p className="text-sm font-bold text-slate-900">Добавить автомобиль</p>
        <div>
          <label className="label" htmlFor="vehicle-plate">Госномер</label>
          <input
            id="vehicle-plate"
            className="input uppercase"
            value={plate}
            onChange={(event) => setPlate(event.target.value)}
            onBlur={normalize}
            placeholder="А123ВС777"
            required
          />
          <p className="mt-1 text-xs text-slate-500">Можно вводить кириллицей или латиницей — номер приведём к единому виду.</p>
        </div>
        <div>
          <label className="label" htmlFor="vehicle-model">Марка / модель</label>
          <input
            id="vehicle-model"
            className="input"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="Lada Granta"
          />
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button type="submit" className="btn w-full" disabled={busy}>
          {busy ? 'Добавляем…' : 'Добавить'}
        </button>
      </form>

      {vehicles.loading && <Loading />}
      {vehicles.error && <ErrorBox message={vehicles.error} onRetry={vehicles.reload} />}
      {vehicles.data?.length === 0 && <EmptyState>Автомобилей пока нет.</EmptyState>}

      <div className="space-y-3">
        {vehicles.data?.map((vehicle) => (
          <div key={vehicle.id} className="card flex items-center justify-between gap-3">
            <div>
              <p className="text-lg font-bold tracking-wide text-slate-900">{vehicle.plateNumber}</p>
              <p className="text-xs text-slate-500">{vehicle.model ?? 'Модель не указана'}</p>
            </div>
            <button
              type="button"
              className="btn-secondary !py-2 text-xs text-rose-600"
              onClick={() => void remove(vehicle)}
            >
              Удалить
            </button>
          </div>
        ))}
      </div>

      {notifyOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 sm:items-center" onClick={closeNotify}>
          <div
            className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Экстренная связь по госномеру"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Мешает выехать</h2>
              <button type="button" aria-label="Закрыть" className="rounded-lg p-2 text-slate-500" onClick={closeNotify}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <form onSubmit={(event) => void notify(event)} className="space-y-3">
              <div>
                <label className="label" htmlFor="block-plate">Госномер мешающего авто</label>
                <input
                  id="block-plate"
                  className="input uppercase"
                  value={blockPlate}
                  onChange={(event) => setBlockPlate(event.target.value)}
                  onBlur={() => setBlockPlate((current) => normalizePlateNumber(current))}
                  placeholder="А123ВС777"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="block-reason">Причина</label>
                <select
                  id="block-reason"
                  className="input"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                >
                  {VEHICLE_BLOCK_REASONS.map((item) => (
                    <option key={item} value={item}>{reasonLabels[item]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="block-message">
                  {reason === 'FREE_TEXT' ? 'Ваше сообщение (обязательно)' : 'Дополнительно (необязательно)'}
                </label>
                <textarea
                  id="block-message"
                  className="input min-h-20"
                  value={freeText}
                  onChange={(event) => setFreeText(event.target.value.slice(0, VEHICLE_MESSAGE_MAX_LENGTH))}
                  maxLength={VEHICLE_MESSAGE_MAX_LENGTH}
                  required={reason === 'FREE_TEXT'}
                  placeholder="Опишите, что происходит"
                />
                <p className="mt-1 text-right text-xs text-slate-400">
                  {freeText.length} / {VEHICLE_MESSAGE_MAX_LENGTH}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={replyRequested}
                    onChange={(event) => setReplyRequested(event.target.checked)}
                  />
                  <span>Хочу, чтобы владелец мог со мной связаться</span>
                </label>
                {replyRequested && (
                  <div className="mt-3 space-y-2">
                    <div>
                      <label className="label" htmlFor="sender-name">Ваше имя</label>
                      <input
                        id="sender-name"
                        className="input"
                        value={senderName}
                        onChange={(event) => setSenderName(event.target.value)}
                        placeholder="Как к вам обращаться"
                        required
                        minLength={2}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="sender-phone">Контактный телефон</label>
                      <input
                        id="sender-phone"
                        type="tel"
                        className="input"
                        value={senderPhone}
                        onChange={(event) => setSenderPhone(event.target.value)}
                        placeholder="+7 916 000-00-00"
                        required
                      />
                    </div>
                    <p className="text-xs text-slate-500">
                      Контакты увидят владелец автомобиля и правление паркинга. Это не личная
                      переписка: руководство видит все обращения.
                    </p>
                  </div>
                )}
              </div>
              {blockError && <p className="text-sm text-rose-600">{blockError}</p>}
              {result && (
                <p className={`rounded-xl p-3 text-sm ${result.found ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                  {result.found
                    ? result.notified
                      ? 'Владелец уведомлён. Обратитесь на пост охраны, если проблема не решена.'
                      : 'Уведомление по этому номеру уже отправлено недавно.'
                    : result.message}
                </p>
              )}
              <button type="submit" className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={blockBusy}>
                {blockBusy ? 'Отправляем…' : 'Отправить уведомление владельцу'}
              </button>
              <p className="text-center text-xs text-slate-400">
                Данные владельца не показываются — уведомление уходит через бэкенд.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
