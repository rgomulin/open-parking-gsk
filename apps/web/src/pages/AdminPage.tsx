import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  kopecksToRubles,
  MAINTENANCE_LOG_VIEWER_ROLES,
  UserRole,
  VEHICLE_ALERT_VIEWER_ROLES,
  VIOLATION_APPROVER_ROLES,
} from '@gsk/shared';
import type {
  AdminInvoiceSummary,
  CreateUserDto,
  FeeCalcMode,
  PublicMeterSettings,
  VoteWeightMode,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { EvidenceActions } from '../components/EvidenceActions';
import { RegistryImportPanel } from '../components/RegistryImportPanel';
import {
  ErrorBox,
  formatMoney,
  Loading,
  PageHeader,
  RolePill,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Poll, RegistryUser, SystemSettings } from '../types';

interface RoleDraft {
  role: RegistryUser['role'];
  isMember: boolean;
  isOwnerNonMember: boolean;
  isStaff: boolean;
}

export function AdminPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === UserRole.ADMIN;
  const isAccountant = user?.role === UserRole.ACCOUNTANT;
  const isChairman = user?.role === UserRole.CHAIRMAN;
  const canFullSettings = isAdmin || isAccountant || isChairman; // тарифы, реквизиты, срок сдачи
  const canViewRegistry = !isAccountant;
  const canViewAlerts = Boolean(user && VEHICLE_ALERT_VIEWER_ROLES.includes(user.role));
  const canViewMaintenance = Boolean(user && MAINTENANCE_LOG_VIEWER_ROLES.includes(user.role));
  const canViewViolations = Boolean(user && VIOLATION_APPROVER_ROLES.includes(user.role));
  const users = useApi<RegistryUser[]>(canViewRegistry ? '/users' : null);
  const settings = useApi<SystemSettings>(canFullSettings ? '/settings' : null);
  const publicSettings = useApi<PublicMeterSettings>(isChairman ? '/settings/public' : null);
  const polls = useApi<Poll[]>(canViewRegistry ? '/portal/polls' : null);
  const finance = useApi<AdminInvoiceSummary>(canFullSettings ? '/admin/invoices/summary' : null);

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedPollId, setSelectedPollId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newUser, setNewUser] = useState<{
    fullName: string;
    phone: string;
    email: string;
    password: string;
    role: RegistryUser['role'];
    isMember: boolean;
    isOwnerNonMember: boolean;
    isStaff: boolean;
    egrnDetails: string;
  }>({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    role: UserRole.USER,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: false,
    egrnDetails: '',
  });
  const [drafts, setDrafts] = useState<Record<string, RoleDraft>>({});
  const [roleError, setRoleError] = useState<string | null>(null);
  const [roleSaved, setRoleSaved] = useState<string | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<SystemSettings | null>(null);
  const [deadlineDraft, setDeadlineDraft] = useState<number | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    if (!users.data) return;
    setDrafts(
      Object.fromEntries(
        users.data.map((item) => [
          item.id,
          {
            role: item.role,
            isMember: item.isMember,
            isOwnerNonMember: item.isOwnerNonMember,
            isStaff: item.isStaff,
          },
        ]),
      ),
    );
  }, [users.data]);

  useEffect(() => {
    if (settings.data) setSettingsDraft(settings.data);
  }, [settings.data]);

  useEffect(() => {
    const day =
      settings.data?.meterSubmissionDeadlineDay ??
      publicSettings.data?.meterSubmissionDeadlineDay;
    if (day !== undefined) setDeadlineDraft(day);
  }, [settings.data, publicSettings.data]);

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
        isOwnerNonMember: newUser.isOwnerNonMember,
        isStaff: newUser.isStaff,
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
        isOwnerNonMember: false,
        isStaff: false,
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
          gskName: settingsDraft.gskName,
          inn: settingsDraft.inn,
          kpp: settingsDraft.kpp,
          bankAccount: settingsDraft.bankAccount,
          bankName: settingsDraft.bankName,
          bik: settingsDraft.bik,
          corrAccount: settingsDraft.corrAccount,
          feeCalcMode: settingsDraft.feeCalcMode,
          baseTariffKopecks: Number(settingsDraft.baseTariffKopecks),
          fixedPartKopecks: Number(settingsDraft.fixedPartKopecks),
          electricityT1Kopecks: Number(settingsDraft.electricityT1Kopecks),
          electricityT2Kopecks: Number(settingsDraft.electricityT2Kopecks),
          meterSubmissionDeadlineDay: Number(
            deadlineDraft ?? settingsDraft.meterSubmissionDeadlineDay,
          ),
          invoiceDueDay: Number(settingsDraft.invoiceDueDay),
          // Технические настройки доступны только администратору.
          ...(isAdmin
            ? {
                voteWeightMode: settingsDraft.voteWeightMode,
                requireMeterPhoto: settingsDraft.requireMeterPhoto,
              }
            : {}),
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
            : isAccountant
              ? 'Счётчики, начисления, платежи и срок сдачи показаний'
              : isChairman
                ? 'Тарифы, реквизиты, начисления, фонды и заседания'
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
        {canViewAlerts && (
          <NavLink
            to="/admin/vehicle-alerts"
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
          >
            Обращения по авто
          </NavLink>
        )}
        {canViewViolations && (
          <NavLink
            to="/admin/violations"
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
          >
            Нарушения
          </NavLink>
        )}
        {canViewMaintenance && (
          <NavLink
            to="/admin/maintenance"
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
          >
            Обходы и ППР
          </NavLink>
        )}
        {canFullSettings && (
          <>
            <NavLink
              to="/admin/billing"
              className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
            >
              Формирование начислений
            </NavLink>
            <NavLink
              to="/admin/finance"
              className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
            >
              Сводка платежей
            </NavLink>
          </>
        )}
      </nav>

      {!isAdmin && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {isAccountant
            ? 'Бухгалтер работает со счётчиками, начислениями, платежами, тарифами, реквизитами и фондами. Голосования, заявки, объявления, реестр, роли и технические настройки недоступны.'
            : 'Правление работает с заявками, доверенностями, документами и реестром счётчиков; председатель дополнительно — с тарифами, начислениями и фондами. Технические настройки и роли — только администратор.'}
        </div>
      )}

      {canFullSettings && (
        <section className="card mb-5">
          <h2 className="mb-1 text-lg font-bold">Настройки тарифов и реквизитов</h2>
          <p className="mb-4 text-sm text-slate-500">
            {settings.data?.gskName ?? 'Загрузка…'} · ввод в рублях, в БД и API — целые копейки
          </p>
          {settings.loading && <Loading />}
          {settings.error && <ErrorBox message={settings.error} onRetry={settings.reload} />}
          {publicSettings.loading && <Loading />}
          {publicSettings.error && (
            <ErrorBox message={publicSettings.error} onRetry={publicSettings.reload} />
          )}
          {settingsDraft && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Реквизиты ГСК
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="gsk-name">Название ГСК</label>
                <input
                  id="gsk-name"
                  className="input"
                  value={settingsDraft.gskName}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, gskName: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="inn">ИНН</label>
                <input
                  id="inn"
                  className="input"
                  value={settingsDraft.inn}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, inn: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="kpp">КПП</label>
                <input
                  id="kpp"
                  className="input"
                  value={settingsDraft.kpp ?? ''}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, kpp: e.target.value || null })}
                />
              </div>
              <div>
                <label className="label" htmlFor="bank-account">Расчётный счёт</label>
                <input
                  id="bank-account"
                  className="input"
                  value={settingsDraft.bankAccount}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, bankAccount: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="bank-name">Название банка</label>
                <input
                  id="bank-name"
                  className="input"
                  value={settingsDraft.bankName}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, bankName: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="bik">БИК</label>
                <input
                  id="bik"
                  className="input"
                  value={settingsDraft.bik}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, bik: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="corr-account">Корреспондентский счёт</label>
                <input
                  id="corr-account"
                  className="input"
                  value={settingsDraft.corrAccount}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, corrAccount: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Тарифы и взносы
                </p>
              </div>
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
              {isAdmin && (
                <div>
                  <label className="label" htmlFor="vote-mode">Вес голосов (тех. настройка)</label>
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
              )}
              <div>
                <label className="label" htmlFor="tariff">Тариф за 1 м², ₽</label>
                <input
                  id="tariff"
                  className="input"
                  type="number"
                  min={0}
                  value={kopecksToRubles(settingsDraft.baseTariffKopecks)}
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
                  value={kopecksToRubles(settingsDraft.fixedPartKopecks)}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      fixedPartKopecks: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </div>
              <div>
                <label className="label" htmlFor="tariff-t1">Тариф Т1, ₽/кВт·ч</label>
                <input
                  id="tariff-t1"
                  className="input"
                  type="number"
                  min={0}
                  step="0.01"
                  value={kopecksToRubles(settingsDraft.electricityT1Kopecks)}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      electricityT1Kopecks: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </div>
              <div>
                <label className="label" htmlFor="tariff-t2">Тариф Т2, ₽/кВт·ч</label>
                <input
                  id="tariff-t2"
                  className="input"
                  type="number"
                  min={0}
                  step="0.01"
                  value={kopecksToRubles(settingsDraft.electricityT2Kopecks)}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      electricityT2Kopecks: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </div>
              {isAdmin && (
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
                  Требовать фото при передаче показаний (тех. настройка)
                </label>
              )}
              <div>
                <label className="label" htmlFor="deadline-day">
                  Срок сдачи, число месяца следующего за отчётным
                </label>
                <input
                  id="deadline-day"
                  className="input"
                  type="number"
                  min={1}
                  max={31}
                  value={deadlineDraft ?? 10}
                  onChange={(event) => setDeadlineDraft(Number(event.target.value))}
                />
              </div>
              <div>
                <label className="label" htmlFor="invoice-due-day">
                  Срок оплаты квитанций, число месяца следующего за периодом
                </label>
                <input
                  id="invoice-due-day"
                  className="input"
                  type="number"
                  min={1}
                  max={31}
                  value={settingsDraft.invoiceDueDay}
                  onChange={(event) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      invoiceDueDay: Number(event.target.value),
                    })
                  }
                />
              </div>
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
                      ...(role === UserRole.CHAIRMAN
                        ? { isMember: false, isOwnerNonMember: false, isStaff: true }
                        : {}),
                    });
                  }}
                >
                  {Object.values(UserRole).map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <p className="label">Признаки лица</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-600">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newUser.isMember}
                      onChange={(e) =>
                        setNewUser({
                          ...newUser,
                          isMember: e.target.checked,
                          ...(e.target.checked ? { isOwnerNonMember: false } : {}),
                        })
                      }
                      className="h-4 w-4 accent-brand-600"
                    />
                    Член ГСК
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newUser.isOwnerNonMember}
                      onChange={(e) =>
                        setNewUser({
                          ...newUser,
                          isOwnerNonMember: e.target.checked,
                          ...(e.target.checked ? { isMember: false } : {}),
                        })
                      }
                      className="h-4 w-4 accent-brand-600"
                    />
                    Собственник без членства
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newUser.isStaff}
                      onChange={(e) => setNewUser({ ...newUser, isStaff: e.target.checked })}
                      className="h-4 w-4 accent-brand-600"
                    />
                    Работает в ГСК
                  </label>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Сотрудник может быть одновременно членом или собственником. Членство и
                  «собственник без членства» несовместимы.
                </p>
              </div>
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

      {canViewRegistry && (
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
                      {item.phone ?? '—'} · {item.email ?? '—'} · мест: {item._count.spots} ·{' '}
                      {item.isMember
                        ? 'член ГСК'
                        : item.isOwnerNonMember
                          ? 'собственник-нечлен'
                          : 'без машино-места'}
                      {item.isStaff ? ' · работает в ГСК' : ''}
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
                              ...(role === UserRole.CHAIRMAN
                                ? { isMember: false, isOwnerNonMember: false, isStaff: true }
                                : {}),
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
                    <div className="w-full sm:w-auto">
                      <p className="label">Признаки лица</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.isMember}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [item.id]: {
                                  ...draft,
                                  isMember: e.target.checked,
                                  ...(e.target.checked ? { isOwnerNonMember: false } : {}),
                                },
                              })
                            }
                            className="h-4 w-4 accent-brand-600"
                          />
                          Член ГСК
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.isOwnerNonMember}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [item.id]: {
                                  ...draft,
                                  isOwnerNonMember: e.target.checked,
                                  ...(e.target.checked ? { isMember: false } : {}),
                                },
                              })
                            }
                            className="h-4 w-4 accent-brand-600"
                          />
                          Собственник-нечлен
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.isStaff}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [item.id]: { ...draft, isStaff: e.target.checked },
                              })
                            }
                            className="h-4 w-4 accent-brand-600"
                          />
                          Работает в ГСК
                        </label>
                      </div>
                    </div>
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
      )}

      {canViewRegistry && (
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
      )}

      {canViewRegistry && (
        <div className="grid gap-3 sm:grid-cols-3">
          <NavLink to="/admin/polls" className="card block hover:border-brand-300">
            <p className="font-bold text-slate-900">Голосования</p>
            <p className="mt-1 text-xs text-slate-500">
              Собрания по 338-ФЗ, повестка, кворум и протоколы
            </p>
          </NavLink>
          <NavLink to="/admin/proxies" className="card block hover:border-brand-300">
            <p className="font-bold text-slate-900">Доверенности</p>
            <p className="mt-1 text-xs text-slate-500">Проверка сканов и подтверждение права голоса</p>
          </NavLink>
          <NavLink to="/admin/documents" className="card block hover:border-brand-300">
            <p className="font-bold text-slate-900">Документы ГСК</p>
            <p className="mt-1 text-xs text-slate-500">Устав, сметы, протоколы и акты</p>
          </NavLink>
          {canViewAlerts && (
            <NavLink to="/admin/vehicle-alerts" className="card block hover:border-brand-300">
              <p className="font-bold text-slate-900">Обращения по авто</p>
              <p className="mt-1 text-xs text-slate-500">
                Кто, кому и что отправил по красной кнопке
              </p>
            </NavLink>
          )}
          {canViewViolations && (
            <NavLink to="/admin/violations" className="card block hover:border-brand-300">
              <p className="font-bold text-slate-900">Нарушения</p>
              <p className="mt-1 text-xs text-slate-500">
                Фото, срок устранения и утверждение предупреждений
              </p>
            </NavLink>
          )}
          {canViewMaintenance && (
            <NavLink to="/admin/maintenance" className="card block hover:border-brand-300">
              <p className="font-bold text-slate-900">Обходы и ППР</p>
              <p className="mt-1 text-xs text-slate-500">
                Чек-листы, журнал обходов охраны и заявки по ним
              </p>
            </NavLink>
          )}
        </div>
      )}

      {canFullSettings && (
        <section className="card mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Начисления и платежи</h2>
              <p className="mt-1 text-sm text-slate-500">
                Все квитанции, сумма начислений, оплаченные и неоплаченные счета.
              </p>
              {finance.data && (
                <p className="mt-2 text-xs text-slate-500">
                  Начислено {formatMoney(finance.data.totalKopecks)} · оплачено{' '}
                  {formatMoney(finance.data.paidKopecks)}
                </p>
              )}
            </div>
            <NavLink to="/admin/finance" className="btn-secondary !px-3 !py-2 text-xs">
              Открыть раздел
            </NavLink>
          </div>
        </section>
      )}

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

      {isAdmin && <RegistryImportPanel />}
    </div>
  );
}
