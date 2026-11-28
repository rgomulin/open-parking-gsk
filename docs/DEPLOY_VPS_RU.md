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
- Caddy или Nginx+certbot для HTTPS, `sudo`, `curl`, `cron`/systemd timer,
  `tzdata` (`Europe/Moscow`), синхронизация времени.
- Node.js/pnpm на сервере не нужны: образы собираются локально/в CI и
  доставляются в registry. PostgreSQL и MinIO не публикуются наружу — только
  внутренняя Docker-сеть.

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

### Проверка перед установкой

```bash
./scripts/vps/bootstrap-backend-user.sh --check       # или --vps-report
./scripts/vps/bootstrap-backend-user.sh --dry-run
```

- `--check` / `--vps-report` — только читает состояние VPS и печатает отчёт:
  ОС, CPU/RAM/диск, часовой пояс и NTP, наличие Docker/compose plugin, sudo,
  curl, ufw, cron, Caddy (бинарник, сервис или контейнер) и fail2ban (клиент и
  сервис), состояние sshd и пользователя, ключ в `authorized_keys`, каталоги и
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

- `Dockerfile` для `apps/api` (multi-stage) и `apps/web` (статическая сборка).
- `docker-compose.prod.yml`: API, PostgreSQL, MinIO, Caddy; только внутренняя
  сеть для БД и хранилища; `MINIO_PUBLIC_ENDPOINT` — HTTPS-домен для подписанных
  ссылок на фото/сканы.
- Продовый `.env` в `/srv/opengsk/config/.env` (права `0600`):
  `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`, MinIO, VAPID, CRON-настройки.
  Демо-сид в прод не применяется; нужен отдельный сценарий первого `ADMIN`.
- Ежедневные бэкапы (`pg_dump` + данные MinIO) в `/srv/opengsk/backups`
  и проверка восстановления.
