#!/usr/bin/env bash
# Создаёт прод-конфигурацию и добавляет блок opengsk в хостовой Caddyfile.
# Работает под opengsk-backend; root нужен только внутри root-owned wrapper
# для установки Caddy-блога (с backup и валидацией).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${ROOT_DIR}/scripts/vps/.env.local}"
PORT_FILE="${VPS_PORT_FILE:-${ROOT_DIR}/scripts/vps/.env.ports.local}"
FORCE_CONFIG=false

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[init-config] %s\n' "$*"; }
usage() {
  cat <<'USAGE'
Использование: scripts/init-config.sh [--force-config] [--help]

  --force-config  перезаписать уже существующие config-файлы (с backup на VPS)
  --help          показать справку
USAGE
}

case "${1:-}" in
  --force-config) FORCE_CONFIG=true ;;
  --help|-h) usage; exit 0 ;;
  '') ;;
  *) die "Неизвестный аргумент: $1. См. --help" ;;
esac

[[ -f "$ENV_FILE" ]] || die "Нет $ENV_FILE"
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
if [[ -f "$PORT_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$PORT_FILE"
fi
set +a

VPS_HOST="${VPS_HOST:-}"
VPS_BACKEND_USER="${VPS_BACKEND_USER:-opengsk-backend}"
VPS_BASE_DIR="${VPS_BASE_DIR:-/srv/opengsk}"
VPS_BACKEND_KEY_PATH="${VPS_BACKEND_KEY_PATH:-}"
VPS_API_PORT="${VPS_API_PORT:-3001}"
VPS_MINIO_PORT="${VPS_MINIO_PORT:-9000}"
WEB_ORIGIN="${DEPLOY_WEB_ORIGIN:-https://opengsk.ru}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -n "$VPS_BACKEND_KEY_PATH" ]] || die "Не задан VPS_BACKEND_KEY_PATH"
command -v openssl >/dev/null 2>&1 || die "Нужен openssl для генерации секретов"

expand_path() {
  local p="$1"
  if [[ "$p" == "~" ]]; then printf '%s' "$HOME"
  elif [[ "${p:0:1}" == '~' && "${p:1:1}" == '/' ]]; then printf '%s' "$HOME/${p:2}"
  else printf '%s' "$p"; fi
}
KEY="$(expand_path "$VPS_BACKEND_KEY_PATH")"
[[ -f "$KEY" ]] || die "Нет приватного ключа: $KEY"

SSH_OPTS=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -i "$KEY")
# shellcheck disable=SC2029
remote() { ssh "${SSH_OPTS[@]}" "${VPS_BACKEND_USER}@${VPS_HOST}" "$@"; }

log "Проверяю доступ под $VPS_BACKEND_USER"
remote 'id -un >/dev/null'

TS="$(date +%Y%m%d-%H%M%S)"
CONFIG_DIR="${VPS_BASE_DIR}/config"
DEPLOY_ENV="${CONFIG_DIR}/deploy.env"
APP_ENV="${CONFIG_DIR}/.env"

remote 'mkdir -p' "$CONFIG_DIR"
remote 'chmod 700' "$CONFIG_DIR"

write_remote_file() {
  local path="$1" content="$2"
  if remote "test -f '$path'"; then
    if [[ "$FORCE_CONFIG" != "true" ]]; then
      log "Файл уже есть, пропускаю: $path (используйте --force-config)"
      return 0
    fi
    remote "cp -a '$path' '${path}.bak.${TS}'"
  fi
  printf '%s\n' "$content" | remote "cat > '$path' && chmod 600 '$path'"
  log "Записан $path"
}

PG_PASSWORD="$(openssl rand -hex 24)"
MINIO_PASSWORD="$(openssl rand -hex 24)"
JWT_SECRET="$(openssl rand -hex 32)"

DEPLOY_CONTENT="POSTGRES_USER=gsk_user
POSTGRES_PASSWORD=${PG_PASSWORD}
POSTGRES_DB=gsk_parking

MINIO_ROOT_USER=gsk_minio_admin
MINIO_ROOT_PASSWORD=${MINIO_PASSWORD}
MINIO_BUCKET=gsk-docs

VPS_API_PORT=${VPS_API_PORT}
VPS_MINIO_PORT=${VPS_MINIO_PORT}
API_TAG=latest"

APP_CONTENT="JWT_SECRET=${JWT_SECRET}
JWT_EXPIRES_IN=1d
WEB_ORIGIN=${WEB_ORIGIN}

MINIO_PUBLIC_ENDPOINT=opengsk.ru
MINIO_PUBLIC_PORT=443
MINIO_PUBLIC_USE_SSL=true

CRON_TIMEZONE=Europe/Moscow
DEMO_MODE=false
DEMO_MAX_USERS=40
DEMO_MAX_STORAGE_BYTES=1073741824"

write_remote_file "$DEPLOY_ENV" "$DEPLOY_CONTENT"
write_remote_file "$APP_ENV" "$APP_CONTENT"

# --- Caddy: сам блок пишется под бэкенд-юзером, в root-Caddyfile только import ---
CADDY_DIR="${VPS_BASE_DIR}/app/caddy"
CADDY_FILE="${CADDY_DIR}/opengsk.caddy"
CADDY_TMP="$(mktemp /private/var/folders/sg/3dncfkvn52dbxhltlvhkxj380000gn/T/opencode/caddy.XXXXXX)"
trap 'rm -f "$CADDY_TMP"' EXIT
sed -e "s|__API_PORT__|${VPS_API_PORT}|g" \
    -e "s|__MINIO_PORT__|${VPS_MINIO_PORT}|g" \
    -e "s|__WEB_ROOT__|${VPS_BASE_DIR}/app/web/dist|g" \
    "$ROOT_DIR/deploy/Caddyfile.opengsk.example" > "$CADDY_TMP"

log "Записываю Caddy-блок в $CADDY_FILE (без root)"
remote "mkdir -p '$CADDY_DIR'"
cat "$CADDY_TMP" | remote "cat > '$CADDY_FILE' && chmod 644 '$CADDY_FILE'"

log "Устанавливаю import в Caddyfile через gsk-deploy (с backup и валидацией)"
remote 'sudo -n /usr/local/sbin/opengsk-deploy caddy-include'

log "Готово. Секреты сгенерированы локально и записаны только на VPS."
