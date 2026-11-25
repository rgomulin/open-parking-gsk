# Личный кабинет пайщика и система управления ГСК / подземным паркингом

Стартовый прототип (Спринт 1): pnpm workspaces + Turborepo, NestJS + Prisma (PostgreSQL 16),
React 19 + Vite + Tailwind CSS + PWA. Соответствует требованиям 338-ФЗ и 152-ФЗ: membership,
кворум по площади/местам, согласие на обработку ПДн, только отечественные способы входа.

## Структура

- `apps/api` — NestJS REST API (`/api`), Prisma-схема, миграции и seed (`prisma/seed.ts`).
- `apps/web` — React 19 + Vite + Tailwind + `vite-plugin-pwa`, mobile-first UI с нижним меню.
- `packages/shared` — общие enum'ы ролей, Zod-схемы, формулы взносов/кворума и QR по ГОСТ Р 56042-2014.
- `docker-compose.yml` — PostgreSQL 16 и S3-хранилище MinIO.

> **Важно:** MinIO удалил образы `minio/minio` с Docker Hub, поэтому в `docker-compose.yml`
> используется последний публично доступный образ MinIO от Bitnami (`bitnamilegacy/minio`). Quay на момент
> настройки отдавал `401 UNAUTHORIZED`, поэтому он не используется.

## Быстрый старт (macOS / Colima)

```bash
# 1. Проверить Colima (при отсутствии: brew install colima docker docker-compose)
colima status || colima start

# 2. Docker Compose CLI: при отсутствии плагина brew install docker-compose
#    и добавить "cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"] в ~/.docker/config.json
docker compose up -d --wait

# 3. Зависимости и переменные окружения
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm install

# 4. База данных, миграция и демо-данные
pnpm db:generate
pnpm db:migrate     # prisma migrate dev --name init
pnpm db:seed

# 5. Разработка
pnpm dev            # API: http://localhost:3001/api  Web: http://localhost:5173
```

Сборка и проверка типов: `pnpm build`, `pnpm typecheck`.

## Демо-пользователи

Пароль для всех: `Password123!`

| Роль | Email | Телефон | Член ГСК | ЕГРН |
|---|---|---|---|---|
| ADMIN | admin@gsk.local | +79160000001 | да | заполнено |
| BOARD_MEMBER | board@gsk.local | +79160000002 | да | заполнено |
| SECURITY | security@gsk.local | +79160000003 | нет | — |
| USER | user1@gsk.local | +79160000004 | да | заполнено |
| USER | user2@gsk.local | +79160000005 | да | **не заполнено** |
| USER | user3@gsk.local | +79160000006 | нет | заполнено |

Повторный `pnpm db:seed` воспроизводим и сбрасывает `pdnConsentAt` к демо-состоянию:
у администратора согласие дано, у остальных — нет (чтобы показать модалку 152-ФЗ при первом входе).

## Авторизация (152-ФЗ)

В UI первая вкладка «Телефон или email» определяет способ входа по наличию `@` во введённом
значении и вызывает нужный эндпоинт; вторая вкладка — звонок-сброс.

1. Телефон + пароль — `POST /api/auth/login/phone`.
2. Email + пароль — `POST /api/auth/login/email`.
3. Звонок-сброс (Flash Call) — `POST /api/auth/flash-call/request` затем
   `POST /api/auth/flash-call/verify`. Интерфейс `FlashCallProvider` реализован моком,
   который печатает 4-значный код в консоли API (российский шлюз подключается заменой провайдера).

Do not use: Telegram, WhatsApp, Google Auth, Apple ID, зарубежные S3/CDN и аналитика.

До подтверждения согласия (`pdnConsentAt == null`) кабинет заблокирован: все защищённые
эндпоинты возвращают `403 { code: 'PDN_CONSENT_REQUIRED' }`, frontend показывает модальное
окно с чекбоксом без предзаполнения. Подтверждение — `POST /api/auth/consent`.

Если согласие отозвано/сброшено на сервере, первый же ответ `403 PDN_CONSENT_REQUIRED`
закрывает кабинет и показывает модалку **без перезагрузки страницы**: клиент не доверяет
устаревшему объекту пользователя и перезапрашивает `/auth/me` (также при возврате в вкладку).

## RBAC

Глобальные guards в порядке: `JwtAuthGuard` → `ConsentGuard` → `RolesGuard`.

- `USER` — свои места, счётчики, квитанции, заявки, объявления, доступные голосования.
- `BOARD_MEMBER` — плюс реестр, доверенности, документы, сводка счётчиков, все заявки.
- `ADMIN` — плюс настройки (`/api/settings`), назначение ролей (`PATCH /api/users/:id/role`).
- `SECURITY` — заявки на въезд/ворота (в этом спринте — просмотр всех заявок).

Правило 338-ФЗ: `BOARD_MEMBER` нельзя назначить пользователю с `isMember = false` —
проверка есть и в общей Zod-схеме, и в `UsersService.updateRole`.

## UI

Вкладки: Главная, Счётчики, Взносы, Голосования, Заявки, Объявления, Профиль/Уведомления.
На мобильных — прокручиваемое нижнее меню с учётом `safe-area-inset-bottom`, на десктопе —
горизонтальные вкладки. Для `ADMIN`/`BOARD_MEMBER` добавляется переключатель «Панель управления».
PWA-манифест и service worker генерируются `vite-plugin-pwa`; иконки — `pnpm --filter @gsk/web icons`.

## Деньги и данные

Все суммы хранятся в копейках (`Int`), площадь — `Decimal(10, 2)`. QR-код квитанции собирается
по ГОСТ Р 56042-2014 (`ST00012|...`), назначение платежа зависит от `isMember`.
В модуле «Мешает выехать» (2-й этап) ФИО и телефон владельца не передаются на frontend.

## Следующий спринт

Подача голосов и доверенностей, загрузка сканов в MinIO, MAX-бот и Web Push,
журнал обходов (`MaintenanceTask`/`MaintenanceLog`), модуль «Мешает выехать».
