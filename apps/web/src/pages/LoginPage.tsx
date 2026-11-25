import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/Icon';

type Mode = 'phone' | 'email' | 'flash';

const demoUsers = [
  { role: 'Председатель', login: 'admin@gsk.local', phone: '+79160000001' },
  { role: 'Правление', login: 'board@gsk.local', phone: '+79160000002' },
  { role: 'Охрана', login: 'security@gsk.local', phone: '+79160000003' },
  { role: 'Пайщик (ЕГРН)', login: 'user1@gsk.local', phone: '+79160000004' },
  { role: 'Пайщик (без ЕГРН)', login: 'user2@gsk.local', phone: '+79160000005' },
  { role: 'Собственник-нечлен', login: 'user3@gsk.local', phone: '+79160000006' },
];

export function LoginPage() {
  const { loginPhone, loginEmail, requestFlashCall, verifyFlashCall, user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('phone');
  const [phone, setPhone] = useState('+79160000004');
  const [email, setEmail] = useState('user1@gsk.local');
  const [password, setPassword] = useState('Password123!');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(false);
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

  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    if (mode === 'phone') {
      void run(() => loginPhone({ phone, password }));
    } else {
      void run(() => loginEmail({ email, password }));
    }
  };

  const submitFlash = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!challenge) {
        const result = await requestFlashCall(phone);
        setChallenge(true);
        setError(`Код отправлен звонком-сбросом, действует ${result.expiresInSeconds} сек.`);
      } else {
        await verifyFlashCall(phone, code);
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
          <h1 className="text-2xl font-bold text-slate-900">ГСК Паркинг</h1>
          <p className="mt-1 text-sm text-slate-500">Личный кабинет пайщика</p>
        </div>

        <div className="card">
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                ['phone', 'Телефон'],
                ['email', 'Email'],
                ['flash', 'Звонок'],
              ] as Array<[Mode, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  setError(null);
                  setChallenge(false);
                }}
                className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                  mode === value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode !== 'flash' ? (
            <form onSubmit={submitPassword} className="space-y-4">
              <div>
                <label className="label" htmlFor="login">
                  {mode === 'phone' ? 'Номер телефона' : 'Email'}
                </label>
                {mode === 'phone' ? (
                  <input
                    id="login"
                    className="input"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+79161234567"
                    autoComplete="tel"
                  />
                ) : (
                  <input
                    id="login"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@example.ru"
                    autoComplete="email"
                  />
                )}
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
              <div>
                <label className="label" htmlFor="flash-phone">
                  Номер телефона
                </label>
                <input
                  id="flash-phone"
                  className="input"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+79161234567"
                  disabled={challenge}
                />
              </div>
              {challenge && (
                <div>
                  <label className="label" htmlFor="flash-code">
                    4 цифры из звонка-сброса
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
                </div>
              )}
              {error && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>
              )}
              <button type="submit" className="btn w-full" disabled={busy}>
                {busy ? 'Проверяем…' : challenge ? 'Подтвердить код' : 'Позвонить мне'}
              </button>
              <p className="flex items-start gap-2 text-xs text-slate-500">
                <Icon name="bell" size={16} className="mt-0.5 shrink-0" />
                В локальной разработке 4-значный код выводится в консоли бэкенда
                (мок-реализация Flash Call).
              </p>
            </form>
          )}
        </div>

        <details className="card mt-4 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-700">
            Демо-учётные данные (пароль Password123!)
          </summary>
          <div className="mt-3 space-y-1 text-slate-600">
            {demoUsers.map((item) => (
              <div key={item.login} className="flex justify-between gap-2">
                <span>{item.role}</span>
                <span className="font-mono text-[11px]">{item.login}</span>
              </div>
            ))}
            <p className="pt-2 text-slate-400">
              Для входа по звонку-сбросу используйте номер из списка.
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
