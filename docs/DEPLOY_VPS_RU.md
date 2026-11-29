# Развёртывание на VPS в РФ (Спринт 10)

Документ заполняется по мере спринта. Сейчас описана первая часть — подготовка
пользователя бэкенда и каталогов. Dockerfile, `docker-compose.prod.yml`, HTTPS
и бэкапы будут добавлены следующими шагами.

## 1. Требования к VPS

- Debian 11/12 Ubuntu 22.04/24.04, дата-центр в РФ, статический IP, DNS-имя.
- root-доступ по SSH-ключу — только на время первичной настройки.
- 2 vCPU, 4 ГБ RAM, 30–40 ГБ SSD.
- Docker Engine + `docker compose` plugin (устанавливаются отдельно до деплоя;
  скрипт ниже только проверяет их наличие).
- Caddy уже установлен на хосте и завершает HTTPS; второй Caddy в Docker
  **не поднимаем** (конфликт 80/443). `sudo`, `curl`, `cron`/systemd timer,
  `tzdata` (`Europe/Moscow`), синхронизация времени, fail2ban.
- Отчёт `--check` отдельно оценивает ресурсы под Docker: архитектуру `x86_64/arm64`,
  ядро 4+, CPU (норма 2+), RAM (норма 4096 MiB, минимум 2048), свободное место
  на `/` (норма 20480 MiB), systemd, cgroups v1/v2, overlayfs и `iptables` для
  NAT. Нехватка RAM/диска или отсутствие cgroups/iptables — `MISSING`,
  пограничные значения — `WARN`.
- Node.js/pnpm на сервере не нужны: образы собираются локально, упаковываются
  через `docker save` и доставляются на VPS по SSH (`docker load`). **Registry на
  VPS не поднимается**, tar-архивы после загрузки удаляются. В Docker только
  `api`, `postgres` и `minio`:
  PostgreSQL не публикуется на хост вообще, API и MinIO — только на
  `127.0.0.1` для хостового Caddy. Статика веба лежит на хосте и раздаётся
  тем же Caddy.

## 2. Подготовка пользователя и каталогов

Локально (на компьютере, откуда будет идти деплой):

```bash
cp scripts/vps/.env.local.example scripts/vps/.env.local
# заполните VPS_HOST и путь к root-ключу
chmod 600 scripts/vps/.env.local
bash scripts/vps/bootstrap-backend-user.sh
```

Скрипт:

1. Создаёт локальную пару ed25519-ключей
   `~/.ssh/id_ed25519_opengsk-backend{,.pub}`, если её нет; если
   приватный ключ есть, а `.pub` потерян — восстанавливает `.pub`. Приватный
   ключ **никогда не отправляется на VPS**.
2. Под root (только при `USE_ROOT_ACCESS=true`) выводит сведения о VPS,
   создаёт пользователя `opengsk-backend` без пароля, добавляет его
   публичный ключ в `authorized_keys` без дублей и готовит каталоги:

   ```
   /srv/opengsk/{app,config,backups,logs,data}
   ```

   `config` и `backups` — `0700`, остальные — `0750`, владелец — новый
   пользователь.
3. Устанавливает root-owned скрипт `/usr/local/sbin/opengsk-deploy` и sudoers
   `opengsk-backend` с whitelist команд `pull|up|restart|ps|logs|health`.
   Пользователь не попадает в группу `docker` и не получает произвольный root.
4. Проверяет вход под новым пользователем и доступ к wrapper через `sudo -n`.

Повторный запуск идемпотентен: пользователь, ключ, каталоги и sudoers не
создаются заново и не дублируются.

### Выбор портов при конфликтах

На VPS могут уже работать другие сайты и БД, поэтому перед настройкой скрипт
проверяет слушаемые порты через `ss -lnt` (при отсутствии — `netstat`) и
выбирает свободные.

- `VPS_API_PORT` (по умолчанию `3001`) и `VPS_MINIO_PORT` (`9000`) — базовые
  значения. Если порт занят другим сервисом, берётся следующий свободный из
  диапазона `VPS_PORT_SCAN_LIMIT` (20 портов). Свой уже поднятый контейнер
  распознаётся по имени `opengsk` — его порт сохраняется.
- `VPS_PORT_STRATEGY=auto` — выбрать свободный; `strict` — упасть с ошибкой,
  если базовый порт занят.
- Выбранные значения записываются в `scripts/vps/.env.ports.local` (игнорируется
  Git) и при повторных запусках перекрывают базовые из `.env.local`. Чтобы
  выбрать порты заново, удалите `.env.ports.local`.
- Caddy остаётся на хосте: `/api` → `127.0.0.1:<API_PORT>`, `files.домен` →
  `127.0.0.1:<MINIO_PORT>`, статика → каталог веба на хосте. PostgreSQL
  собственного проекта порт на хост не публикует, поэтому чужой `5432` не мешает.

### Проверка перед установкой

```bash
./scripts/vps/bootstrap-backend-user.sh --check       # или --vps-report
./scripts/vps/bootstrap-backend-user.sh --dry-run
```

- `--check` / `--vps-report` — только читает состояние VPS и печатает отчёт:
  ОС, CPU/RAM/диск, часовой пояс и NTP, наличие Docker/compose plugin, sudo,
  curl, cron, Caddy (бинарник, сервис или контейнер), fail2ban (клиент и сервис)
  и фаервола (ufw, firewalld, nftables или iptables — не только ufw), состояние
  sshd и пользователя, ключ в `authorized_keys`, каталоги и
  их права, wrapper/sudoers, Docker-контейнеры и порты. В конце —
  `OK / MISSING / WARN` и список того, что нужно доустановить.
- `--dry-run` — тот же отчёт плюс план локальных и удалённых действий. Ни
  локальные ключи, ни VPS не изменяются.
- Оба режима подключаются под root, если `USE_ROOT_ACCESS=true` и root-ключ
  есть, иначе под бэкенд-пользователем. Единственное возможное локальное
  изменение — запись отпечатка хоста в `known_hosts` при первом подключении.

### Флаг root-доступа

`USE_ROOT_ACCESS` — **локальный** флаг в `.env.local`, а не настройка sshd.
Скрипт не отключает root-вход на сервере. Если пользователь уже создан,
поставьте `USE_ROOT_ACCESS=false` — скрипт только проверяет доступ под бэкендом
и не будет трогать сервер под root. Чтобы снова выполнить настройку под root,
верните флаг в `true`.

## 3. Следующие шаги спринта

- `Dockerfile` для `apps/api` (multi-stage). Веб собирается отдельно, а готовый
  `apps/web/dist` кладётся на хост — отдельный nginx-контейнер не нужен.
- `docker-compose.prod.yml`: только API, PostgreSQL и MinIO. API и MinIO
  публикуются на `127.0.0.1` на выбранные порты, PostgreSQL — только во
  внутренней сети. Caddy остаётся на хосте и проксирует `/api` и `files.домен`,
  а также раздаёт статику. `MINIO_PUBLIC_ENDPOINT` — HTTPS-домен для подписанных
  ссылок на фото/сканы.
- Продовый `.env` в `/srv/opengsk/config/.env` (права `0600`):
  `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`, MinIO, VAPID, CRON-настройки.
  Демо-сид в прод не применяется; нужен отдельный сценарий первого `ADMIN`.
- Продовый `.env` дополнить ограничениями демо:
  `DEMO_MAX_USERS=40`, `DEMO_MAX_STORAGE_BYTES=1073741824`. Первое не даёт
  тестовому админу создать больше 40 пользователей (включая импорт реестра —
  лишние строки пропускаются), второе суммирует размер всех объектов MinIO перед
  каждой загрузкой и отклоняет файл, если лимит превышен. Пофайловые лимиты уже
  есть: 20 МБ на документ/скан, 5 МБ на фото, до 3 фото на заявку.
- Логи Docker в `docker-compose.prod.yml` ограничить
  `logging.options: {max-size: 10m, max-file: 3}`; Caddy уже ротирует свои логи
  (20 МиБ, 5 файлов).
- `scripts/backup.sh` — ежедневный `pg_dump` + снимок volume MinIO в
  `/srv/opengsk/backups/{daily,weekly}`; daily хранится 7 дней, weekly — 4 копии.
  Запуск через cron под `opengsk-backend`.

### Доставка образов без registry

Решение: не поднимать registry и не хранить на VPS образы в виде tar-архивов.
Схема деплоя:

1. Локально собираются образы API и web (multi-stage `Dockerfile`).
2. `docker save` → поток через SSH → `docker load` на VPS под
   `opengsk-backend` через root-owned wrapper `gsk-deploy`.
3. Архив на VPS не сохраняется; после `load` запускается `opengsk-deploy up`.
4. Старые теги проекта удаляются targeted-очисткой (только образы с меткой
   проекта), чтобы в локальном store Docker оставался текущий набор.

Оговорка: `docker load` всё равно раскладывает слои в `/var/lib/docker` — это
устройство самого Docker, избежать этого нельзя. Мы не держим registry и не
храним tar, а также чистим старые версии, поэтому постоянно хранится только
текущий набор образов.

### Практический деплой

- `Dockerfile.api` — multi-stage сборка из корня монорепозитория (shared + API +
  Prisma). Миграции применяются при старте контейнера.
- `docker-compose.prod.yml` — `api`, `postgres`, `minio`; образ API помечен
  `gsk.project=opengsk` для targeted-очистки.
- `scripts/deploy.sh [tag]` — локально собирает образ и статику, копирует compose
  и `apps/web/dist`, передаёт образ через `docker save | ssh ... gsk-deploy load`,
  выставляет `API_TAG`, выполняет `up`, `prune-project` и `health`. Root не
  используется: всё идёт под `opengsk-backend` через sudo-wrapper. Образ
  собирается с `--platform linux/amd64` (переопределяется через
  `DEPLOY_PLATFORM`) через buildx, если он доступен; при передаче печатаются
  размер, объём отправки и ETA.
- `scripts/deploy.sh --demo` — демо-деплой: включает `DEMO_MODE=true`,
  собирает фронт с `VITE_DEMO_BADGE=true`, после `up` применяет `prisma db seed`
  через публичный `/api/demo/reset` и ставит hourly-cron сброса. Все изменения
  демо-данных сбрасываются к чистому seed раз в час.
- `scripts/setup-demo-cron.sh` — идемпотентно добавляет в crontab
  `opengsk-backend` строку `0 * * * *` с вызовом `/api/demo/reset` и логом в
  `logs/demo-reset.log`. Root не нужен.
- В шапке всех страниц полного демо показывается обратный отсчёт до сброса:
  frontend читает `/api/demo/status` (`nextResetAt`, `serverNow`) и обновляет
  счётчик каждую секунду; при обнулении страница перезагружается.
- `scripts/deploy.sh --real` (по умолчанию) — боевой режим: без seed и cron;
  первого `ADMIN` создаёт `scripts/create-admin.sh` отдельно после деплоя.
- `scripts/init-config.sh` генерирует случайные секреты локально и создаёт оба
  файла под `opengsk-backend`; `--force-config` перезаписывает их с backup.
- Блок Caddy хранится в `/etc/caddy/opengsk.caddy` с владельцем `root:root` и
  правами `0644`: бэкенд-пользователь может читать его через Caddy, но не может
  изменить. Запись идёт через `gsk-deploy caddy-write`, в root-овый Caddyfile
  один раз добавляется `import` через `gsk-deploy caddy-include`; перед каждым
  изменением делается backup, при неудачной валидации — откат. Существующие
  сайты не переписываются.
- В `gsk-deploy` добавлены действия `load` и `prune-project`.
