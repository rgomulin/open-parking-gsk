import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { APP_NAME, CONTACT_EMAIL, DEMO_FULL_MODE, DEMO_MODE, DEMO_PASSWORD, DEMO_QUICK_LOGIN } from '../api/demo/flag';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/Icon';
import { LegalLinks } from '../components/LegalLinks';

type Mode = 'password' | 'flash';

const LOCAL_DEMO_PASSWORD = 'Password123!';

/** В демо-сборке логины и телефоны берём из вымышленного набора данных. */
const demoUsers = DEMO_MODE ? DEMO_QUICK_LOGIN : [
  { role: 'Администратор', login: 'admin@gsk.local', phone: '+79160000001' },
  { role: 'Правление', login: 'board@gsk.local', phone: '+79160000002' },
  { role: 'Председатель', login: 'chairman@gsk.local', phone: '+79160000007' },
  { role: 'Бухгалтер', login: 'accountant@gsk.local', phone: '+79160000008' },
  { role: 'Охрана', login: 'security@gsk.local', phone: '+79160000003' },
  { role: 'Пайщик (ЕГРН)', login: 'user1@gsk.local', phone: '+79160000004' },
  { role: 'Пайщик (без ЕГРН)', login: 'user2@gsk.local', phone: '+79160000005' },
  { role: 'Собственник-нечлен', login: 'user3@gsk.local', phone: '+79160000006' },
  { role: 'Сотрудник-собственник', login: 'staff-owner@gsk.local', phone: '+79160000009' },
  { role: 'Сотрудник-член ГСК', login: 'staff-member@gsk.local', phone: '+79160000010' },
];

const loginPassword = DEMO_MODE ? DEMO_PASSWORD : LOCAL_DEMO_PASSWORD;
const defaultPhone = DEMO_MODE ? DEMO_QUICK_LOGIN[3].phone : '+79160000004';

/** Вымышленный «входящий» номер: последние 4 цифры — код подтверждения. */
function formatIncomingPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== 11 || !digits.startsWith('7')) return phone;
  return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9)}`;
}

export function LoginPage() {
  const { loginPhone, loginEmail, requestFlashCall, verifyFlashCall, user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('password');
  // Одно поле: presence of '@' означает email, иначе это номер телефона.
  const [identity, setIdentity] = useState(defaultPhone);
  const [flashPhone, setFlashPhone] = useState(defaultPhone);
  const [password, setPassword] = useState(loginPassword);
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(false);
  const [incomingCall, setIncomingCall] = useState<{
    requestId: string;
    incomingPhone: string;
    expiresInSeconds: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to="/" replace />;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** Быстрый вход по демо-номеру: подставляем номер в поле и сразу логинимся. */
  const loginAsDemo = (phone: string): void => {
    if (busy) return;
    setMode('password');
    setIdentity(phone);
    setPassword(loginPassword);
    void run(() => loginPhone({ phone, password: loginPassword }));
  };

  const isEmail = identity.trim().includes('@');

  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    const value = identity.trim();
    if (value.includes('@')) {
      void run(() => loginEmail({ email: value, password }));
    } else {
      void run(() => loginPhone({ phone: value, password }));
    }
  };

  const submitFlash = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!challenge || !incomingCall) {
        const result = await requestFlashCall(flashPhone);
        setIncomingCall({
          requestId: result.requestId,
          incomingPhone: result.incomingPhone ?? '',
          expiresInSeconds: result.expiresInSeconds,
        });
        setChallenge(true);
        setCode('');
        setError(null);
      } else {
        await verifyFlashCall(flashPhone, code, incomingCall.requestId);
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-2xl font-bold text-white shadow-lg">
            P
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-slate-500">Личный кабинет пайщика</p>
        </div>

        <div className="card">
          <p className="mb-4 rounded-xl border border-brand-100 bg-brand-50 p-3 text-xs text-slate-700">
            Хотите персональный сайт для своего ГСК? Напишите на{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-brand-700 underline decoration-brand-300 underline-offset-2">
              {CONTACT_EMAIL}
            </a>{' '}
            — расскажем, как подключить сервис для вашего кооператива.
          </p>
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                ['password', 'Телефон или email'],
                ['flash', 'Звонок-сброс'],
              ] as Array<[Mode, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  setError(null);
                  setChallenge(false);
                  setIncomingCall(null);
                  setCode('');
                }}
                className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                  mode === value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'password' ? (
            <form onSubmit={submitPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="login">
                    Телефон или email
                  </label>
                  <span className="mb-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                    {isEmail ? 'Email' : 'Телефон'}
                  </span>
                </div>
                <input
                  id="login"
                  className="input"
                  value={identity}
                  onChange={(event) => setIdentity(event.target.value)}
                  placeholder="+79161234567 или name@example.ru"
                  autoComplete="username"
                />
              </div>
              <div>
                <label className="label" htmlFor="password">
                  Пароль
                </label>
                <input
                  id="password"
                  className="input"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
              {error && <p className="text-sm text-rose-600">{error}</p>}
              <button type="submit" className="btn w-full" disabled={busy}>
                {busy ? 'Входим…' : 'Войти'}
              </button>
              <p className="text-center text-xs text-slate-400">
                Только отечественные способы авторизации — без зарубежных OAuth
              </p>
            </form>
          ) : (
            <form onSubmit={(event) => void submitFlash(event)} className="space-y-4">
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Эмуляция входа.</strong> Реальный звонок не совершается и номер никуда не
                передаётся: «входящий» вызов и его код показываются прямо здесь. Боевой шлюз не
                подключён — договор с оператором связи владелец системы заключает самостоятельно.
              </p>
              <div>
                <label className="label" htmlFor="flash-phone">
                  Номер телефона
                </label>
                <input
                  id="flash-phone"
                  className="input"
                  value={flashPhone}
                  onChange={(event) => setFlashPhone(event.target.value)}
                  placeholder="+79161234567"
                  disabled={challenge}
                />
              </div>
              {challenge && incomingCall && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-3 rounded-2xl border-2 border-brand-200 bg-brand-50/70 p-4 shadow-sm"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xl text-white">
                    ☎
                  </span>
                  <span>
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                      Эмулируемый входящий вызов
                    </span>
                    <span className="block font-mono text-lg font-bold text-slate-900">
                      {formatIncomingPhone(incomingCall.incomingPhone)}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Введите последние 4 цифры · {incomingCall.expiresInSeconds} сек.
                    </span>
                  </span>
                </div>
              )}
              {challenge && (
                <div>
                  <label className="label" htmlFor="flash-code">
                    Последние 4 цифры номера
                  </label>
                  <input
                    id="flash-code"
                    className="input text-center text-2xl tracking-[0.5em]"
                    inputMode="numeric"
                    maxLength={4}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                    placeholder="0000"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setChallenge(false);
                      setIncomingCall(null);
                      setCode('');
                      setError(null);
                    }}
                    className="mt-2 text-xs font-medium text-brand-700 underline decoration-brand-300 underline-offset-2"
                  >
                    Запросить новый вызов
                  </button>
                </div>
              )}
              {error && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>
              )}
              <button type="submit" className="btn w-full" disabled={busy}>
                {busy ? 'Проверяем…' : challenge ? 'Войти с кодом' : 'Позвонить мне'}
              </button>
              <p className="flex items-start gap-2 text-xs text-slate-500">
                <Icon name="bell" size={16} className="mt-0.5 shrink-0" />
                Код — последние 4 цифры показанного номера. Никакие данные в реальный шлюз не
                передаются.
              </p>
            </form>
          )}
        </div>

        {DEMO_MODE && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <strong>Все данные вымышленные.</strong> ФИО, телефоны, адреса, номера автомобилей и
            банковские реквизиты созданы только для демонстрации — реальных персональных данных
            здесь нет. Демо работает полностью в браузере, без бэкенда и базы данных. Звонок-сброс
            эмулируется, реальные договоры с операторами связи заключает владелец системы.
          </p>
        )}
        {DEMO_FULL_MODE && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <strong>Полное демо с бэкендом.</strong> Звонок-сброс тоже эмулируется: «входящий» номер
            и код приходят от тестового API, настоящий шлюз не используется и договоры не
            заключаются.
          </p>
        )}

        <details className="card mt-4 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-700">
            Демо-учётные данные (пароль {loginPassword})
          </summary>
          <div className="mt-3 space-y-1 text-slate-600">
            {demoUsers.map((item) => (
              <div key={item.login} className="flex flex-wrap items-center justify-between gap-2">
                <span>{item.role}</span>
                <span className="font-mono text-[11px]">
                  {item.login} ·{' '}
                  <button
                    type="button"
                    disabled={busy}
                    title={`Войти как ${item.role}`}
                    aria-label={`Войти как ${item.role} (${item.phone})`}
                    onClick={() => loginAsDemo(item.phone)}
                    className="text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-800 hover:decoration-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {item.phone}
                  </button>
                </span>
              </div>
            ))}
            <p className="pt-2 text-slate-400">
              Нажмите на номер телефона — он подставится в поле и вход выполнится сразу.
              В первом поле можно ввести email или телефон; для звонка-сброса — телефон.
            </p>
          </div>
        </details>

        <div className="mt-6 text-center">
          <p className="mb-2 text-xs text-slate-400">
            Обрабатываем только данные, необходимые для работы личного кабинета.
            Метрики и сторонние сервисы не используются.
          </p>
          <LegalLinks />
        </div>
      </div>
    </div>
  );
}
