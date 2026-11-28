#!/usr/bin/env bash
# Подготовка VPS к деплою бэкенда @gsk/api (Спринт 10).
#
# Root используется только при USE_ROOT_ACCESS=true, и это ЛОКАЛЬНЫЙ флаг:
# конфигурацию sshd на сервере скрипт НЕ меняет. Вернув флаг в true, можно
# снова зайти на VPS под root. После настройки пользователя деплой идёт
# только под VPS_BACKEND_USER с локальным приватным ключом.
#
# Приватный ключ бэкенда создаётся и остаётся на локальной машине;
# на VPS попадает только публичный ключ.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${SCRIPT_DIR}/.env.local}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[vps] %s\n' "$*"; }

[[ -f "$ENV_FILE" ]] || die "Не найден $ENV_FILE. Скопируйте ${SCRIPT_DIR}/.env.local.example и заполните его."
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

expand_path() {
  local p="$1"
  if [[ "$p" == "~" ]]; then
    printf '%s' "$HOME"
  elif [[ "${p:0:1}" == '~' && "${p:1:1}" == '/' ]]; then
    printf '%s' "$HOME/${p:2}"
  else
    printf '%s' "$p"
  fi
}

VPS_HOST="${VPS_HOST:-}"
VPS_SSH_PORT="${VPS_SSH_PORT:-22}"
VPS_ROOT_USER="${VPS_ROOT_USER:-root}"
VPS_ROOT_KEY_PATH="${VPS_ROOT_KEY_PATH:-}"
VPS_BACKEND_USER="${VPS_BACKEND_USER:-opengsk-backend}"
VPS_BACKEND_KEY_PATH="${VPS_BACKEND_KEY_PATH:-}"
VPS_BASE_DIR="${VPS_BASE_DIR:-/srv/opengsk}"
COMPOSE_REL_PATH="${COMPOSE_REL_PATH:-app/docker-compose.prod.yml}"
USE_ROOT_ACCESS="${USE_ROOT_ACCESS:-true}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -n "$VPS_BACKEND_KEY_PATH" ]] || die "Не задан VPS_BACKEND_KEY_PATH"
[[ "$VPS_BACKEND_USER" =~ ^[a-z_][a-z0-9_-]*\$?$ ]] || die "Некорректное имя VPS_BACKEND_USER: $VPS_BACKEND_USER"
[[ "$VPS_BASE_DIR" =~ ^/[A-Za-z0-9_./-]+$ ]] || die "Некорректный VPS_BASE_DIR: $VPS_BASE_DIR"
[[ "$COMPOSE_REL_PATH" =~ ^[A-Za-z0-9_./-]+$ ]] || die "Некорректный COMPOSE_REL_PATH: $COMPOSE_REL_PATH"
[[ "$VPS_SSH_PORT" =~ ^[0-9]+$ ]] || die "Некорректный VPS_SSH_PORT: $VPS_SSH_PORT"

case "$USE_ROOT_ACCESS" in
  true|TRUE|1|yes|YES) USE_ROOT=true ;;
  false|FALSE|0|no|NO) USE_ROOT=false ;;
  *) die "USE_ROOT_ACCESS должен быть true или false" ;;
esac

ROOT_KEY="$(expand_path "$VPS_ROOT_KEY_PATH")"
BACKEND_KEY="$(expand_path "$VPS_BACKEND_KEY_PATH")"
BACKEND_PUB="${BACKEND_KEY}.pub"

check_key_perms() {
  local key="$1" perms tail
  perms="$(stat -c '%a' "$key" 2>/dev/null || stat -f '%Lp' "$key" 2>/dev/null || printf '?')"
  if [[ "$perms" =~ ^[0-7]{3,4}$ ]]; then
    tail="${perms: -2}"
    [[ "$tail" == "00" ]] || log "ВНИМАНИЕ: права на $key — $perms; рекомендуется 600"
  fi
}

SSH_OPTS=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -p "$VPS_SSH_PORT")

# --- Локальный ключ бэкенда: есть пару -> используем, нет -> создаём locally ---
if [[ -f "$BACKEND_KEY" && ! -f "$BACKEND_PUB" ]]; then
  log "Восстанавливаю .pub из локального приватного ключа"
  ssh-keygen -y -f "$BACKEND_KEY" > "$BACKEND_PUB"
elif [[ ! -f "$BACKEND_KEY" && -f "$BACKEND_PUB" ]]; then
  die "Есть только $BACKEND_PUB без приватного ключа — удалите пару или восстановите $BACKEND_KEY"
elif [[ ! -f "$BACKEND_KEY" && ! -f "$BACKEND_PUB" ]]; then
  mkdir -p "$(dirname "$BACKEND_KEY")"
  log "Генерирую локально ed25519-ключ для $VPS_BACKEND_USER"
  ssh-keygen -q -t ed25519 -N '' -C "${VPS_BACKEND_USER}@${VPS_HOST}" -f "$BACKEND_KEY"
fi
chmod 600 "$BACKEND_KEY"
chmod 644 "$BACKEND_PUB"
check_key_perms "$BACKEND_KEY"

PUB_KEY="$(head -n 1 "$BACKEND_PUB" | tr -d '\r')"
[[ "$PUB_KEY" == ssh-* ]] || die "Не удалось прочитать публичный ключ из $BACKEND_PUB"

# --- Однократная настройка под root (только по локальному флагу) ---
remote_provision() {
  [[ -f "$ROOT_KEY" ]] || die "Не найден root-ключ: $ROOT_KEY"
  check_key_perms "$ROOT_KEY"
  log "Подключаюсь под $VPS_ROOT_USER для однократной настройки сервера"

  # shellcheck disable=SC2086
  ssh "${SSH_OPTS[@]}" -i "$ROOT_KEY" "${VPS_ROOT_USER}@${VPS_HOST}" 'bash -s' \
    -- "$VPS_BACKEND_USER" "$VPS_BASE_DIR" "$COMPOSE_REL_PATH" "$PUB_KEY" <<'REMOTE_SCRIPT'
set -euo pipefail
USER_NAME="$1"
BASE_DIR="$2"
COMPOSE_REL="$3"
PUB_KEY="$4"

rlog() { printf '[vps] %s\n' "$*"; }
command -v useradd >/dev/null 2>&1 || { echo 'ERROR: useradd не найден' >&2; exit 1; }

rlog '=== Сведения о VPS ==='
# shellcheck disable=SC1091
. /etc/os-release 2>/dev/null || true
printf 'OS: %s (%s)\n' "${PRETTY_NAME:-unknown}" "$(uname -m)"
printf 'CPU: %s\n' "$(nproc 2>/dev/null || printf '?')"
printf 'RAM: %s\n' "$(free -h 2>/dev/null | awk '/^Mem:/{print $2}' || printf '?')"
printf 'Disk: %s\n' "$(df -h / 2>/dev/null | tail -n 1)"
printf 'Timezone: %s\n' "$(date '+%Z %z')"
if command -v docker >/dev/null 2>&1; then
  docker --version
  docker compose version 2>/dev/null || rlog 'ВНИМАНИЕ: docker compose plugin не найден'
else
  rlog 'ВНИМАНИЕ: Docker не установлен — нужен Docker Engine + compose plugin'
fi
if command -v ufw >/dev/null 2>&1; then
  ufw status 2>/dev/null || true
fi

if id -u "$USER_NAME" >/dev/null 2>&1; then
  rlog "Пользователь $USER_NAME уже существует — не создаём заново"
else
  useradd -m -s /bin/bash "$USER_NAME"
  rlog "Создан пользователь $USER_NAME"
fi
# Вход только по SSH-ключу, пароль не используется.
passwd -l "$USER_NAME" >/dev/null 2>&1 || true

USER_HOME="$(getent passwd "$USER_NAME" | cut -d: -f6)"
[[ -n "$USER_HOME" && -d "$USER_HOME" ]] || { echo 'ERROR: нет домашнего каталога пользователя' >&2; exit 1; }
install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$USER_HOME/.ssh"
AUTH_KEYS="$USER_HOME/.ssh/authorized_keys"
touch "$AUTH_KEYS"
chmod 0600 "$AUTH_KEYS"
chown "$USER_NAME:$USER_NAME" "$AUTH_KEYS"
if grep -Fqx -- "$PUB_KEY" "$AUTH_KEYS"; then
  rlog 'Публичный ключ уже установлен — дублей не добавляем'
else
  printf '%s\n' "$PUB_KEY" >> "$AUTH_KEYS"
  rlog 'Публичный ключ добавлен в authorized_keys'
fi

for d in app config backups logs data; do
  install -d -m 0750 -o "$USER_NAME" -g "$USER_NAME" "$BASE_DIR/$d"
done
chmod 0700 "$BASE_DIR/config" "$BASE_DIR/backups"
rlog "Каталоги готовы: $BASE_DIR (config и backups — 0700)"

# Деплой под новым пользователем: только whitelist команд через root-owned wrapper.
command -v sudo >/dev/null 2>&1 || { echo 'ERROR: sudo не установлен — нужен для ограниченного деплоя' >&2; exit 1; }
WRAPPER=/usr/local/sbin/opengsk-deploy
WRAPPER_TMP="$(mktemp)"
cat > "$WRAPPER_TMP" <<'WRAPPER_EOF'
#!/bin/sh
set -eu
BASE_DIR='__BASE_DIR__'
COMPOSE_FILE="$BASE_DIR/app/docker-compose.prod.yml"
ACTION="${1:-}"
case "$ACTION" in
  pull)    docker compose -f "$COMPOSE_FILE" pull ;;
  up)      docker compose -f "$COMPOSE_FILE" up -d --remove-orphans ;;
  restart) docker compose -f "$COMPOSE_FILE" restart ;;
  ps)      docker compose -f "$COMPOSE_FILE" ps ;;
  logs)    docker compose -f "$COMPOSE_FILE" logs --tail 200 ;;
  health)  curl -fsS http://127.0.0.1:3001/api/health ;;
  *) echo 'Usage: opengsk-deploy {pull|up|restart|ps|logs|health}' >&2; exit 2 ;;
esac
WRAPPER_EOF
sed -i "s|__BASE_DIR__|$BASE_DIR|g" "$WRAPPER_TMP"
if ! cmp -s "$WRAPPER_TMP" "$WRAPPER"; then
  install -m 0750 -o root -g root "$WRAPPER_TMP" "$WRAPPER"
  rlog "Обновлён $WRAPPER"
fi
rm -f "$WRAPPER_TMP"

SUDOERS=/etc/sudoers.d/opengsk-backend
SUDOERS_TMP="$(mktemp)"
cat > "$SUDOERS_TMP" <<EOF
# Generated by bootstrap-backend-user.sh — не редактировать вручную.
Cmnd_Alias OPENGSK_DEPLOY = $WRAPPER
$USER_NAME ALL=(root) NOPASSWD: OPENGSK_DEPLOY
EOF
chmod 0440 "$SUDOERS_TMP"
if ! cmp -s "$SUDOERS_TMP" "$SUDOERS"; then
  install -m 0440 -o root -g root "$SUDOERS_TMP" "$SUDOERS"
  rlog "Обновлён $SUDOERS"
fi
rm -f "$SUDOERS_TMP"
if command -v visudo >/dev/null 2>&1 && ! visudo -cf "$SUDOERS" >/dev/null 2>&1; then
  echo "ERROR: sudoers-файл $SUDOERS не прошёл проверку visudo" >&2
  exit 1
fi
rlog 'Настройка под root завершена (sshd не изменялся)'
REMOTE_SCRIPT
}

# --- Проверка входа под бэкенд-пользователем (без root) ---
verify_backend() {
  log "Проверяю доступ под $VPS_BACKEND_USER"
  ssh "${SSH_OPTS[@]}" -i "$BACKEND_KEY" "${VPS_BACKEND_USER}@${VPS_HOST}" 'bash -s' \
    -- "$VPS_BASE_DIR" "$PUB_KEY" <<'REMOTE_VERIFY'
set -euo pipefail
BASE_DIR="$1"
PUB_KEY="$2"
printf '[verify] user=%s home=%s\n' "$(id -un)" "$HOME"
for d in app config backups logs data; do
  if [[ -d "$BASE_DIR/$d" ]]; then
    printf '[verify] dir ok: %s (%s)\n' "$d" "$(stat -c '%a %U:%G' "$BASE_DIR/$d")"
  else
    echo "ERROR: нет каталога $BASE_DIR/$d" >&2
    exit 1
  fi
done
if grep -Fqx -- "$PUB_KEY" "$HOME/.ssh/authorized_keys"; then
  printf '[verify] authorized_keys: ok\n'
else
  echo 'ERROR: публичный ключ не найден в authorized_keys' >&2
  exit 1
fi
if command -v sudo >/dev/null 2>&1; then
  if sudo -n -l /usr/local/sbin/opengsk-deploy >/dev/null 2>&1; then
    printf '[verify] sudo opengsk-deploy: ok\n'
  else
    echo 'ERROR: sudo не разрешает /usr/local/sbin/opengsk-deploy' >&2
    exit 1
  fi
fi
REMOTE_VERIFY
}

if [[ "$USE_ROOT" == "true" ]]; then
  remote_provision
  verify_backend
  log 'Готово. Root-ключ нужен только для повторного запуска с USE_ROOT_ACCESS=true.'
else
  log 'USE_ROOT_ACCESS=false — root не используется (локальный флаг)'
  if ! verify_backend; then
    die "Проверка под $VPS_BACKEND_USER не прошла. Включите USE_ROOT_ACCESS=true и запустите скрипт снова."
  fi
  log 'Готово. Настройка под root не выполнялась.'
fi
