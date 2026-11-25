import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { UserRole } from '@gsk/shared';
import type { CreateUserDto, FeeCalcMode, VoteWeightMode } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { EvidenceActions } from '../components/EvidenceActions';
import {
  ErrorBox,
  formatDate,
  formatMoney,
  Loading,
  PageHeader,
  RolePill,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { GskDoc, Poll, ProxyDoc, RegistryUser, SystemSettings } from '../types';

interface RoleDraft {
  role: RegistryUser['role'];
  isMember: boolean;
}

export function AdminPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === UserRole.ADMIN;
  const users = useApi<RegistryUser[]>('/users');
  const proxies = useApi<ProxyDoc[]>('/admin/proxies');
  const documents = useApi<GskDoc[]>('/admin/documents');
  const settings = useApi<SystemSettings>(isAdmin ? '/settings' : null);
  const polls = useApi<Poll[]>('/portal/polls');

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedPollId, setSelectedPollId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newUser, setNewUser] = useState({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    role: UserRole.USER as RegistryUser['role'],
    isMember: true,
    egrnDetails: '',
  });
  const [drafts, setDrafts] = useState<Record<string, RoleDraft>>({});
  const [roleError, setRoleError] = useState<string | null>(null);
  const [roleSaved, setRoleSaved] = useState<string | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<SystemSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    if (!users.data) return;
    setDrafts(
      Object.fromEntries(
        users.data.map((item) => [item.id, { role: item.role, isMember: item.isMember }]),
      ),
    );
  }, [users.data]);

  useEffect(() => {
    if (settings.data) setSettingsDraft(settings.data);
  }, [settings.data]);

  useEffect(() => {
    if (users.data?.length && !selectedUserId) setSelectedUserId(users.data[0].id);
  }, [users.data, selectedUserId]);

  useEffect(() => {
    if (polls.data?.length && !selectedPollId) setSelectedPollId(polls.data[0].id);
  }, [polls.data, selectedPollId]);

  const saveRole = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setRoleError(null);
    setRoleSaved(null);
    try {
      await api(`/users/${id}/role`, { method: 'PATCH', body: draft });
      setRoleSaved(id);
      users.reload();
    } catch (err) {
      setRoleError(errorMessage(err));
    }
  };

  const createUser = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const body: Record<string, unknown> = {
        fullName: newUser.fullName,
        password: newUser.password,
        role: newUser.role,
        isMember: newUser.isMember,
        egrnDetails: newUser.egrnDetails || null,
      };
      if (newUser.phone) body.phone = newUser.phone;
      if (newUser.email) body.email = newUser.email;
      await api('/users', { method: 'POST', body: body as CreateUserDto });
      setCreateOpen(false);
      setNewUser({
        fullName: '',
        phone: '',
        email: '',
        password: '',
        role: UserRole.USER,
        isMember: true,
        egrnDetails: '',
      });
      users.reload();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const saveSettings = async () => {
    if (!settingsDraft) return;
    setSettingsError(null);
    setSettingsSaved(false);
    try {
      await api('/settings', {
        method: 'PATCH',
        body: {
          feeCalcMode: settingsDraft.feeCalcMode,
          voteWeightMode: settingsDraft.voteWeightMode,
          baseTariffKopecks: Number(settingsDraft.baseTariffKopecks),
          fixedPartKopecks: Number(settingsDraft.fixedPartKopecks),
          electricityT1Kopecks: Number(settingsDraft.electricityT1Kopecks),
          electricityT2Kopecks: Number(settingsDraft.electricityT2Kopecks),
          requireMeterPhoto: settingsDraft.requireMeterPhoto,
        },
      });
      setSettingsSaved(true);
      settings.reload();
    } catch (err) {
      setSettingsError(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Панель управления"
        subtitle={
          isAdmin
            ? 'Настройки ГСК, финансы и роли'
            : user?.role === UserRole.CHAIRMAN
              ? 'Разделы председателя: без настроек сайта, хостинга и ролей'
              : 'Разделы правления ГСК'
        }
      />

      <nav className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        <NavLink
          to="/admin"
          end
          className="shrink-0 rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white"
        >
          Обзор
        </NavLink>
        <NavLink
          to="/admin/meters"
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
        >
          Показания счётчиков
        </NavLink>
      </nav>

      {!isAdmin && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Правление может работать с заявками, доверенностями, документами и реестром счётчиков.
          Изменение настроек, тарифов, реквизитов, финансов и ролей доступно только администратору.
        </div>
      )}

      {isAdmin && (
        <section className="card mb-5">
          <h2 className="mb-1 text-lg font-bold">Настройки ГСК</h2>
          <p className="mb-4 text-sm text-slate-500">
            {settings.data?.gskName ?? 'Загрузка…'} · все суммы хранятся в копейках
          </p>
          {settings.loading && <Loading />}
          {settings.error && <ErrorBox message={settings.error} onRetry={settings.reload} />}
          {settingsDraft && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="fee-mode">Расчёт взносов</label>
                <select
                  id="fee-mode"
                  className="input"
                  value={settingsDraft.feeCalcMode}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, feeCalcMode: e.target.value as FeeCalcMode })
                  }
                >
                  <option value="PER_SQM">По площади (PER_SQM)</option>
                  <option value="FIXED_PER_SPOT">Фикс за место</option>
                  <option value="HYBRID">Гибрид</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="vote-mode">Вес голосов</label>
                <select
                  id="vote-mode"
                  className="input"
                  value={settingsDraft.voteWeightMode}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      voteWeightMode: e.target.value as VoteWeightMode,
                    })
                  }
                >
                  <option value="BY_AREA">По площади (BY_AREA)</option>
                  <option value="BY_SPOT">По количеству мест</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="tariff">Тариф за 1 м², ₽</label>
                <input
                  id="tariff"
                  className="input"
                  type="number"
                  min={0}
                  value={settingsDraft.baseTariffKopecks / 100}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      baseTariffKopecks: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </div>
              <div>
                <label className="label" htmlFor="fixed-part">Фиксированная часть, ₽</label>
                <input
                  id="fixed-part"
                  className="input"
                  type="number"
                  min={0}
                  value={settingsDraft.fixedPartKopecks / 100}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      fixedPartKopecks: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">
                  Электроэнергия: Т1 {formatMoney(settingsDraft.electricityT1Kopecks)} · Т2{' '}
                  {formatMoney(settingsDraft.electricityT2Kopecks)} за кВт·ч
                </p>
              </div>
              <label className="flex items-center gap-2 sm:col-span-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={settingsDraft.requireMeterPhoto}
                  onChange={(event) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      requireMeterPhoto: event.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-brand-600"
                />
                Требовать фото при передаче показаний
              </label>
              <div className="sm:col-span-2">
                <button type="button" className="btn" onClick={() => void saveSettings()}>
                  Сохранить настройки
                </button>
              </div>
              {settingsSaved && <div className="sm:col-span-2"><SuccessNote>Настройки сохранены</SuccessNote></div>}
              {settingsError && <div className="sm:col-span-2"><ErrorBox message={settingsError} /></div>}
            </div>
          )}
        </section>
      )}

      {isAdmin && (
        <section className="card mb-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Новый пользователь</h2>
              <p className="text-sm text-slate-500">
                В том числе сторонний председатель по трудовому договору
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => setCreateOpen(!createOpen)}>
              {createOpen ? 'Закрыть' : 'Добавить'}
            </button>
          </div>
          {createOpen && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="new-name">ФИО</label>
                <input
                  id="new-name"
                  className="input"
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="new-phone">Телефон</label>
                <input
                  id="new-phone"
                  className="input"
                  value={newUser.phone}
                  onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                  placeholder="+79161234567"
                />
              </div>
              <div>
                <label className="label" htmlFor="new-email">Email</label>
                <input
                  id="new-email"
                  className="input"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="name@example.ru"
                />
              </div>
              <div>
                <label className="label" htmlFor="new-password">Пароль</label>
                <input
                  id="new-password"
                  className="input"
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="new-role">Роль</label>
                <select
                  id="new-role"
                  className="input"
                  value={newUser.role}
                  onChange={(e) => {
                    const role = e.target.value as RegistryUser['role'];
                    setNewUser({
                      ...newUser,
                      role,
                      isMember: role === UserRole.CHAIRMAN ? false : newUser.isMember,
                    });
                  }}
                >
                  {Object.values(UserRole).map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              </div>
              {newUser.role === UserRole.CHAIRMAN ? (
                <div>
                  <label className="label" htmlFor="new-chairman-type">Тип председателя</label>
                  <select
                    id="new-chairman-type"
                    className="input"
                    value={newUser.isMember ? 'member' : 'external'}
                    onChange={(e) =>
                      setNewUser({ ...newUser, isMember: e.target.value === 'member' })
                    }
                  >
                    <option value="external">Сторонний (трудовой договор)</option>
                    <option value="member">Член ГСК</option>
                  </select>
                </div>
              ) : (
                <label className="flex items-center gap-2 pt-6 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={newUser.isMember}
                    onChange={(e) => setNewUser({ ...newUser, isMember: e.target.checked })}
                    className="h-4 w-4 accent-brand-600"
                  />
                  Член ГСК
                </label>
              )}
              <div className="sm:col-span-2">
                <label className="label" htmlFor="new-egrn">Реквизиты ЕГРН (необязательно)</label>
                <input
                  id="new-egrn"
                  className="input"
                  value={newUser.egrnDetails}
                  onChange={(e) => setNewUser({ ...newUser, egrnDetails: e.target.value })}
                />
              </div>
              {createError && <div className="sm:col-span-2"><ErrorBox message={createError} /></div>}
              <div className="sm:col-span-2">
                <button type="button" className="btn" disabled={creating} onClick={() => void createUser()}>
                  {creating ? 'Создаём…' : 'Создать пользователя'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="card mb-5">
        <h2 className="mb-1 text-lg font-bold">Реестр пайщиков</h2>
        <p className="mb-4 text-sm text-slate-500">
          {isAdmin ? 'Назначение ролей' : 'Просмотр реестра (изменение ролей — только администратор)'}
        </p>
        {users.loading && <Loading />}
        {users.error && <ErrorBox message={users.error} onRetry={users.reload} />}
        <div className="space-y-2">
          {users.data?.map((item) => {
            const draft = drafts[item.id];
            const invalid = draft?.role === UserRole.BOARD_MEMBER && !draft.isMember;
            return (
              <div key={item.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{item.fullName}</p>
                    <p className="text-xs text-slate-500">
                      {item.phone ?? '—'} · {item.email ?? '—'} · мест: {item._count.spots}
                    </p>
                  </div>
                  <RolePill role={item.role} />
                </div>
                {isAdmin && draft && (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <div className="min-w-40 flex-1">
                      <label className="label">Роль</label>
                      <select
                        className="input"
                        value={draft.role}
                        onChange={(e) => {
                          const role = e.target.value as RegistryUser['role'];
                          setDrafts({
                            ...drafts,
                            [item.id]: {
                              ...draft,
                              role,
                              isMember: role === UserRole.CHAIRMAN ? false : draft.isMember,
                            },
                          });
                        }}
                      >
                        {Object.values(UserRole).map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </div>
                    {draft.role === UserRole.CHAIRMAN ? (
                      <div className="min-w-40 flex-1">
                        <label className="label">Тип председателя</label>
                        <select
                          className="input"
                          value={draft.isMember ? 'member' : 'external'}
                          onChange={(e) =>
                            setDrafts({
                              ...drafts,
                              [item.id]: { ...draft, isMember: e.target.value === 'member' },
                            })
                          }
                        >
                          <option value="external">Сторонний (трудовой договор)</option>
                          <option value="member">Член ГСК</option>
                        </select>
                      </div>
                    ) : (
                      <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          checked={draft.isMember}
                          onChange={(e) =>
                            setDrafts({
                              ...drafts,
                              [item.id]: { ...draft, isMember: e.target.checked },
                            })
                          }
                          className="h-4 w-4 accent-brand-600"
                        />
                        Член ГСК
                      </label>
                    )}
                    <button
                      type="button"
                      className="btn !px-3 !py-2 text-xs"
                      disabled={invalid}
                      onClick={() => void saveRole(item.id)}
                    >
                      Сохранить
                    </button>
                  </div>
                )}
                {invalid && (
                  <p className="mt-2 text-xs text-rose-600">
                    338-ФЗ: членом правления можно назначить только члена ГСК.
                  </p>
                )}
                {roleSaved === item.id && <div className="mt-2"><SuccessNote>Роль обновлена</SuccessNote></div>}
              </div>
            );
          })}
        </div>
        {roleError && <div className="mt-3"><ErrorBox message={roleError} /></div>}
      </section>

      <section className="card mb-5">
        <h2 className="mb-1 text-lg font-bold">Пакеты документов пайщиков</h2>
        <p className="mb-4 text-sm text-slate-500">
          Подготовьте пакет для выбранного пайщика и передайте его ему, если пайщик не может
          скачать самостоятельно. В пакет входят только его бюллетени и обезличенные итоги.
        </p>
        {users.loading && <Loading />}
        {polls.loading && <Loading />}
        {users.error && <ErrorBox message={users.error} onRetry={users.reload} />}
        {polls.error && <ErrorBox message={polls.error} onRetry={polls.reload} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="package-user">Пайщик</label>
            <select
              id="package-user"
              className="input"
              value={selectedUserId}
              onChange={(event) => setSelectedUserId(event.target.value)}
            >
              {users.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} · {item.role}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="package-poll">Голосование</label>
            <select
              id="package-poll"
              className="input"
              value={selectedPollId}
              onChange={(event) => setSelectedPollId(event.target.value)}
            >
              {polls.data?.map((poll) => (
                <option key={poll.id} value={poll.id}>
                  {poll.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        {selectedUserId && selectedPollId && (
          <EvidenceActions pollId={selectedPollId} targetUserId={selectedUserId} />
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 text-lg font-bold">Доверенности</h2>
          {proxies.loading && <Loading />}
          {proxies.error && <ErrorBox message={proxies.error} onRetry={proxies.reload} />}
          {proxies.data?.length === 0 && <p className="text-sm text-slate-500">Доверенностей нет.</p>}
          {proxies.data?.map((proxy) => (
            <div key={proxy.id} className="border-t border-slate-100 py-2 text-sm first:border-0">
              <p className="font-medium">{proxy.principal.fullName} → {proxy.agent.fullName}</p>
              <p className="text-xs text-slate-500">
                до {formatDate(proxy.validUntil)} · {proxy.isApproved ? 'одобрена' : 'на проверке'}
              </p>
            </div>
          ))}
        </section>

        <section className="card">
          <h2 className="mb-3 text-lg font-bold">Документы ГСК</h2>
          {documents.loading && <Loading />}
          {documents.error && <ErrorBox message={documents.error} onRetry={documents.reload} />}
          {documents.data?.length === 0 && <p className="text-sm text-slate-500">Документов нет.</p>}
          {documents.data?.map((doc) => (
            <div key={doc.id} className="border-t border-slate-100 py-2 text-sm first:border-0">
              <p className="font-medium">{doc.title}</p>
              <p className="truncate text-xs text-slate-500">{doc.fileUrl}</p>
            </div>
          ))}
        </section>
      </div>

      <section className="card mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Показания счётчиков</h2>
            <p className="mt-1 text-sm text-slate-500">
              Ведомость за месяц, фильтры «сдали / не сдали», фото и выгрузка в Excel.
            </p>
          </div>
          <NavLink to="/admin/meters" className="btn-secondary !px-3 !py-2 text-xs">
            Открыть ведомость
          </NavLink>
        </div>
      </section>
    </div>
  );
}
