import { useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { legalOperator } from '../legal/operator';
import { Icon } from './Icon';
import { LegalLinks } from './LegalLinks';

/** 152-ФЗ: доступ к кабинету заблокирован, пока согласие не подтверждено. */
export function ConsentModal() {
  const { acceptConsent, logout } = useAuth();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!checked || busy) return;
    setBusy(true);
    setError(null);
    try {
      await acceptConsent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <form onSubmit={submit} className="card w-full max-w-lg">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Icon name="shield" size={24} />
          </span>
          <div>
            <h2 className="text-lg font-bold">Согласие на обработку персональных данных</h2>
            <p className="text-sm text-slate-500">Требуется при первом входе — 152-ФЗ</p>
          </div>
        </div>

        <div className="max-h-52 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
          <p>
            Я даю {legalOperator.shortName} согласие на обработку моих персональных данных
            (ФИО, номер телефона, адрес электронной почты, сведения о машино-месте, показания
            счётчиков, данные о взносах, голоса, заявки и настройки уведомлений).
          </p>
          <p>
            <strong>Цели:</strong> ведение реестра пайщиков, расчёт взносов, проведение собраний и
            голосований, обработка заявок, направление уведомлений.{' '}
            <strong>Срок:</strong> до отзыва согласия или прекращения членства.{' '}
            <strong>Территория:</strong> Российская Федерация, без трансграничной передачи.
          </p>
          <p>
            Полный текст согласия и политика обработки персональных данных открываются по
            ссылкам ниже. Я подтверждаю, что ознакомлен(а) с ними до дачи согласия.
          </p>
          <LegalLinks className="!justify-start" />
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
            className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-brand-600"
          />
          <span className="text-sm text-slate-700">
            Даю согласие на обработку персональных данных на условиях документа «Согласие на
            обработку персональных данных»; с «Политикой обработки персональных данных»
            ознакомлен(а).
          </span>
        </label>

        {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button type="submit" className="btn flex-1" disabled={!checked || busy}>
            {busy ? 'Сохраняем…' : 'Продолжить в личный кабинет'}
          </button>
          <button type="button" className="btn-secondary flex-1" onClick={logout}>
            Выйти
          </button>
        </div>
      </form>
    </div>
  );
}
