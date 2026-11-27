# Спринт 8: Система уведомлений — «колокольчик», настройки, MAX, Web Push и Cron-напоминания

Переходим к Спринту 8. Изучи `CLAUDE.md` (особенно разделы 1, 2, 3 и 7 — пункт «Спринт 8»),
`.cursorrules`, текущую структуру `apps/api`, `apps/web`, `packages/shared`,
`apps/api/prisma/schema.prisma` и мок-слой `apps/web/src/api/demo`.

Сейчас всё подготовлено, но не работает: поля `NotificationPreference`, `maxChatId` и `webPushSubs`
есть в БД, однако типы уведомлений — просто строки, проверки флагов разбросаны по сервисам
(`!== false` в одном месте, `!pref?.flag` в другом), `channelMax`, `channelWebPush`, `remindMeters`,
`remindInvoices` и `remindPolls` не читаются вообще, напоминаний нет, «колокольчика» с бейджем нет.
Реализуй сквозную систему: единый диспетчер уведомлений, «колокольчик» со счётчиком непрочитанных,
экран персональных настроек, доставку в MAX и Web Push и Cron-напоминания. Одновременно обнови
офлайн-демо (`VITE_DEMO_MODE=true`), чтобы новые экраны работали на GitHub Pages без бэкенда.

### 0. Правила и границы спринта

- 152-ФЗ: MAX — отечественный мессенджер, интеграция разрешена; Telegram, WhatsApp, Google Auth,
  Apple ID, зарубежные S3/CDN и зарубежная аналитика по-прежнему ЗАПРЕЩЕНЫ. В тексте для MAX и в
  payload Web Push **не передавай** ФИО, телефоны, госномера, номера мест и суммы — только общий
  смысл («Новое уведомление ГСК») и ссылку на ЛК; детали пользователь видит после входа в ЛК.
  Приватный VAPID-ключ и токен бота хранятся только в env на бэкенде, в клиент уходит только
  публичный VAPID-ключ.
- Все каналы необязательны: без `MAX_BOT_TOKEN` и VAPID-ключей приложение работает как раньше,
  ошибки доставки логируются, но не роняют основную операцию. Никаких реальных внешних вызовов в
  демо-сборке и unit-тестах.
- Спринт 7 не переписываем: переход `WARNING_ACTIVE → BLOCKED` остаётся ленивым при чтении, без
  Cron. Реальный СКУД не трогать. Деньги — только копейки (`Int`), площадь — `Decimal(10, 2)`.
- `BOARD_MEMBER` видит только свои уведомления; админские рассылки от имени правления оформляются
  через тот же диспетчер. Бухгалтер-собственник (`AccountantScopeGuard`) сохраняет доступ к своим
  `/api/portal/notifications*`, но не получает чужие уведомления.

### 1. Общий слой и единый диспетчер (`packages/shared`, `apps/api`)

- Создай `packages/shared/src/schemas/notifications.ts`: `NotificationType` (`METER_REMINDER`,
  `INVOICE`, `POLL`, `TICKET`, `VEHICLE_BLOCK`, `VIOLATION`, `PROXY`), `NotificationChannel`
  (`IN_APP`, `MAX`, `WEB_PUSH`), Zod-схемы `notificationPreferenceSchema` /
  `updateNotificationPreferenceSchema` и view-типы `NotificationView`,
  `NotificationPreferenceView`. Добавь `canNotify(pref, type, channel)` с единой семантикой:
  **отсутствующая запись или отсутствующее поле = значение по умолчанию `true`**, а не «не отправлять».
  Соответствие события флагу: `METER_REMINDER → remindMeters`, `INVOICE → remindInvoices`,
  `POLL → remindPolls`, `TICKET → notifyTickets`, `VEHICLE_BLOCK → notifyVehicleBlock`,
  `VIOLATION → notifyViolations`, `PROXY → notifyProxy` (новый флаг, по умолчанию `true`).
  Покрой это 10 unit-тестами.
- Prisma: введи enum `NotificationType`, переведи `Notification.type` с `String` на enum,
  добавь индекс `(userId, createdAt, isRead)` и модель `ReminderLog` (`key String @unique`,
  `userId`, `type NotificationType`, `sentAt DateTime @default(now())`) для защиты Cron от дублей.
  Миграцию (`..._sprint8_notifications`) примени на локальной PostgreSQL; `seed.ts` должен быть
  воспроизводимым. Добавь флаг `notifyProxy` в `NotificationPreference`.
- Новый `NotificationModule` / `NotificationService` (`apps/api/src/notifications`) с методом
  `notify({ userId, type, title, body, link?, eventKey? })`: создаёт строку `Notification` только
  если включён `IN_APP`, затем отправляет в MAX и Web Push по включённым каналам; возвращает
  результат, логирует ошибки каналов, но не пробрасывает их наружу. Один вызов = одна запись в БД и
  не более одной доставки в каждый канал.
- Замени все прямые `prisma.notification.create` вызовы на диспетчер: `billing.service.ts`
  (оплата квитанции), `proxies.service.ts` (новая доверенность), `portal.service.ts`
  (`VEHICLE_BLOCK`), `security.service.ts` и `admin/security-admin.service.ts` (`VIOLATION`),
  `moderation.service.ts` (`TICKET`), `violation-status.ts` (ленивый переход в `BLOCKED`), а также создатели
  уведомлений в `seed.ts`. Убери разнобой проверок. При регистрации (`AuthService` /
  `UsersService.create`) и для уже существующих пользователей (бэкап в `seed.ts` или отдельный
  скрипт) создай `NotificationPreference` со значениями по умолчанию.

### 2. «Колокольчик», живое обновление и настройки

- Счётчик `unreadNotifications` уже есть в `/api/portal/summary` — используй его в UI. Добавь
  `GET /api/portal/notifications/stream` (`@Sse`) с событием `notification` и `unread`, начальным
  `_ping` и keep-alive; авторизация и `AccountantScopeGuard` — как у остальных портальных ручек.
  На клиенте — `EventSource` с откатом на опрос раз в 30 с, если SSE недоступен/закрылся.
- `GET /api/portal/notifications/preferences` и `PATCH /api/portal/notifications/preferences`
  (валидация `updateNotificationPreferenceSchema`) — только свои настройки. Добавь
  `POST /api/portal/notifications/read-all`; существующий `PATCH .../notifications/:id/read` сохрани.
- В `AppLayout.tsx` добавь кнопку-«колокольчик» с бейджем непрочитанных рядом с демо-бейджем,
  ведущую на раздел уведомлений в ЛК; счётчик обновляется по SSE/опросу и сбрасывается после
  прочтения. В `ProfilePage.tsx` вынеси вкладки «Уведомления» (список с «Прочитать все») и
  «Настройки»: чекбоксы семи типов событий и трёх каналов, кнопка «Сохранить», текущий статус
  привязки MAX и Web Push. Показывай понятные подсказки, что при выключенном `IN_APP` уведомление
  придёт только в выбранные каналы.

### 3. Чат-бот MAX

- Добавь зависимость `@maxhub/max-bot-api`, env `MAX_BOT_TOKEN` (и опциональный `MAX_API_URL`) в
  `.env.example` обоих приложений. `MaxService` с `sendMessage(chatId, text)` — ленивый singleton,
  таймаут, fail-soft без утечки ПДн в логи. Отправка только при `channelMax = true` и наличии
  `user.maxChatId`.
- Привязка: в настройках кнопка «Привязать MAX» показывает ссылку на бота и одноразовый код;
  `POST /api/portal/notifications/max/bind` принимает код, проверяет его (TTL 10 минут, одно
  использование, отдельная модель или поле в `NotificationPreference`) и записывает `maxChatId`.
  Бот по `/start <код>` подтверждает привязку и пишет короткий ответ; `GET` возвращает только
  статус `isBound` (сам `maxChatId` наружу не отдаём), `DELETE /api/portal/notifications/max`
  отвязывает. В демо привязка имитируется локально.

### 4. Web Push (VAPID)

- Добавь `web-push` в `apps/api`, env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
  (`mailto:...`) и скрипт генерации ключей `pnpm --filter @gsk/api vapid:generate` с инструкцией в
  `README-dev.md`. Публичный ключ отдаёт `GET /api/portal/notifications/push/vapid-public-key`.
- `POST /api/portal/notifications/push/subscribe` (Zod: `endpoint`, `keys.p256dh`, `keys.auth`) —
  upsert подписки в `User.webPushSubs` (Json-массив, без дублей по `endpoint`);
  `DELETE /api/portal/notifications/push/unsubscribe` удаляет подписку. Отправка в диспетчере —
  через `web-push`, только при `channelWebPush = true` и наличии подписок, с пакетной очисткой
  «мёртвых» подписок по ответам 404/410.
- Переведи `vite-plugin-pwa` на стратегию `injectManifest` с `apps/web/src/sw.ts`
  (`precacheAndRoute(self.__WB_MANIFEST)` + обработчики `push` и `notificationclick`). Сохрани
  `registerType: 'prompt'`, `injectRegister: false`, ручной `registerSW` в `main.tsx` и работу
  `UpdateBanner` (Спринт 7/8) — обновление сборки не должно ломать push-подписку.
- В настройках кнопка «Разрешить уведомления» запрашивает `Notification.permission` и вызывает
  `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` (перевод
  `urlBase64ToUint8Array`), выключение — отписывается. В демо — имитация без реального браузерного
  push.

### 5. Cron-напоминания

- Добавь `@nestjs/schedule`, подключи `ScheduleModule.forRoot()` в `AppModule`; таймзона
  `Europe/Moscow` через env `CRON_TIMEZONE` (по умолчанию), время запуска заданий задаётся
  константами/env, а не «магическими» выражениями в коде.
- Три задания (все — через `NotificationService`, значит флаги и каналы соблюдаются):
  1. **Счётчики:** для пользователей со своими местами и без показаний за текущий период —
     `METER_REMINDER` со сроком сдачи из `SystemSettings`; с учётом `remindMeters`.
  2. **Квитанции:** для новых/неоплаченных `Invoice` — `INVOICE` с суммой в копейках, конвертируемой
     в рубли только на frontend; с учётом `remindInvoices`.
  3. **Голосования:** активные `Poll` с `closesAt` через N часов и недостигнутым кворумом —
     `POLL` только участникам с правом голоса (`MEMBERS_ONLY` — `isMember = true`, `ALL_OWNERS` —
     все собственники); с учётом `remindPolls`.
- Дедупликация через уникальный `ReminderLog.key` (например, `METER:<userId>:<YYYY-MM>`,
  `INVOICE:<invoiceId>`, `POLL:<pollId>:<userId>:24h`); используй `createMany({ skipDuplicates: true })`
  или подавление P2002, чтобы повторный запуск не спамил. Тихие часы (22:00–08:00 МСК) —
  пропускать отправку, но оставлять ключ, чтобы утром не прилетел дубль.

### 6. Демо, данные и документация

- Дополни `apps/web/src/api/demo` (`types.ts`, `data.ts`, `store.ts`, `views.ts`, `handler.ts`):
  настройки уведомлений на пользователя, «колокольчик» со счётчиком, `read-all`, SSE-имитацию
  (или опрос локального store), кнопку «Смоделировать напоминание» вместо Cron, имитацию привязки
  MAX и Web Push с пометкой «демо». Реальные SDK и сеть не использовать. **Подними
  `DEMO_STATE_VERSION` с 2 до 3**, чтобы «Сбросить демо-данные» очищал и новые данные.
- Обнови `README.md` («Что уже сделано» — Спринт 8, возможности по ролям), `README-dev.md`
  (раздел про GitHub Pages/обновление и «Следующий спринт (9)»), `CLAUDE.md` и `.cursorrules`
  (состав версии, RBAC, снятие пометки «MAX и Cron — Спринт 8», описание новых ручек и env).
  Запись в `docs/history.md` добавь **в том же коммите, в начало файла**: заголовок — на
  английском, подробное описание — по-русски (см. `agents.md`).

### 7. Проверка

- `pnpm typecheck`, `pnpm test` (юнит-тесты `canNotify`, статусов и dedup-ключей + smoke),
  `pnpm build`, `pnpm --filter @gsk/web build:demo`.
- HTTP-сценарии: новый пользователь получает `NotificationPreference` со всеми `true`;
  выключенный канал/тип не создаёт запись и не вызывает отправку; отсутствие MAX/VAPID-env не
  ломает `notify`; бухгалтер видит только свои уведомления; SSE доставляет событие и обновляет
  счётчик; `read-all` обнуляет бейдж; повторный запуск Cron не создаёт дублей по `ReminderLog`;
  голосование `MEMBERS_ONLY` не рассылается собственникам-нечленам.
- В браузере проверь «колокольчик», вкладки настроек и демо-сборку с
  `VITE_BASE_PATH=/open-parking-gsk/`: переключатели сохраняются после перезагрузки, сброс демо
  возвращает исходное состояние, баннер обновления из Спринта 7 по-прежнему работает, ошибок
  консоли нет.
