#!/usr/bin/env bash
# Деплой без registry: локальная сборка → docker save → SSH → docker load на VPS.
# Все удалённые операции идут под opengsk-backend через sudo-wrapper (без root).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${ROOT_DIR}/scripts/vps/.env.local}"
VPS_HOST=""
VPS_BACKEND_USER=""

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[deploy] %s\n' "$*"; }

[[ -f "$ENV_FILE" ]] || die "Нет $ENV_FILE"
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

VPS_HOST="${VPS_HOST:-}"
VPS_BACKEND_USER="${VPS_BACKEND_USER:-opengsk-backend}"
VPS_BASE_DIR="${VPS_BASE_DIR:-/srv/opengsk}"
VPS_BACKEND_KEY_PATH="${VPS_BACKEND_KEY_PATH:-}"
WEB_ORIGIN="${DEPLOY_WEB_ORIGIN:-https://opengsk.ru}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -f "$ROOT_DIR/Dockerfile.api" ]] || die "Нет Dockerfile.api"
[[ -f "$ROOT_DIR/docker-compose.prod.yml" ]] || die "Нет docker-compose.prod.yml"

expand_path() {
  local p="$1"
  if [[ "$p" == "~" ]]; then printf '%s' "$HOME"
  elif [[ "${p:0:1}" == '~' && "${p:1:1}" == '/' ]]; then printf '%s' "$HOME/${p:2}"
  else printf '%s' "$p"; fi
}
BACKEND_KEY="$(expand_path "$VPS_BACKEND_KEY_PATH")"
[[ -f "$BACKEND_KEY" ]] || die "Нет приватного ключа: $BACKEND_KEY"

TAG="${1:-$(git -C "$ROOT_DIR" rev-parse --short HEAD)}"
API_IMAGE="opengsk-api:${TAG}"
TMP_DIR="$(mktemp -d /private/var/folders/sg/3dncfkvn52dbxhltlvhkxj380000gn/T/opencode/deploy.XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

SSH_OPTS=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -i "$BACKEND_KEY")
# shellcheck disable=SC2029
remote() { ssh "${SSH_OPTS[@]}" "${VPS_BACKEND_USER}@${VPS_HOST}" "$@"; }

log "Проверяю конфигурацию на сервере"
remote "test -f '$VPS_BASE_DIR/config/.env' && test -f '$VPS_BASE_DIR/config/deploy.env' \
  || { echo 'ERROR: нет config/.env или config/deploy.env' >&2; exit 1; }"

log "Собираю API-образ $API_IMAGE"
docker build -f "$ROOT_DIR/Dockerfile.api" -t "$API_IMAGE" "$ROOT_DIR"

log "Собираю статику веба"
VITE_API_URL="${WEB_ORIGIN}/api" pnpm --filter @gsk/web build
[[ -d "$ROOT_DIR/apps/web/dist" ]] || die "Не собрался apps/web/dist"

log "Копирую compose и статику"
remote "mkdir -p '$VPS_BASE_DIR/app/web/dist'"
scp "${SSH_OPTS[@]}" "$ROOT_DIR/docker-compose.prod.yml" \
  "${VPS_BACKEND_USER}@${VPS_HOST}:${VPS_BASE_DIR}/app/docker-compose.prod.yml"
tar -C "$ROOT_DIR/apps/web/dist" -czf "$TMP_DIR/web.tar.gz" .
remote "tar -xzf - -C '$VPS_BASE_DIR/app/web/dist'" < "$TMP_DIR/web.tar.gz"

log "Отправляю образ через docker save / docker load"
docker save "$API_IMAGE" | gzip > "$TMP_DIR/api.tar.gz"
remote "sudo -n /usr/local/sbin/opengsk-deploy load" < "$TMP_DIR/api.tar.gz"

log "Выставляю API_TAG=$TAG и поднимаю стек"
remote "sed -i 's|^API_TAG=.*|API_TAG=${TAG}|' '$VPS_BASE_DIR/config/deploy.env'"
remote "sudo -n /usr/local/sbin/opengsk-deploy up"
remote "sudo -n /usr/local/sbin/opengsk-deploy prune-project"

log "Проверка health"
remote "sudo -n /usr/local/sbin/opengsk-deploy health"
log "Готово. Tar-архивы удалены локально; на VPS они не сохранялись."
