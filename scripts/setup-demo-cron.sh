#!/usr/bin/env bash
# Устанавливает (идемпотентно) hourly-сброс демо-базы в crontab бэкенд-юзера.
# Root не нужен: crontab принадлежит opengsk-backend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${ROOT_DIR}/scripts/vps/.env.local}"
PORT_FILE="${VPS_PORT_FILE:-${ROOT_DIR}/scripts/vps/.env.ports.local}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[demo-cron] %s\n' "$*"; }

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
VPS_BACKEND_KEY_PATH="${VPS_BACKEND_KEY_PATH:-}"
VPS_BASE_DIR="${VPS_BASE_DIR:-/srv/opengsk}"
VPS_API_PORT="${VPS_API_PORT:-3001}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -n "$VPS_BACKEND_KEY_PATH" ]] || die "Не задан VPS_BACKEND_KEY_PATH"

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

MARKER='gsk-demo-hourly-reset'
CRON_LINE="0 * * * * curl -fsS -X POST http://127.0.0.1:${VPS_API_PORT}/api/demo/reset >> ${VPS_BASE_DIR}/logs/demo-reset.log 2>&1 # ${MARKER}"

log "Проверяю доступ под $VPS_BACKEND_USER"
remote 'mkdir -p '"$VPS_BASE_DIR"'/logs'
EXISTING="$(remote 'crontab -l 2>/dev/null || true')"
if printf '%s\n' "$EXISTING" | grep -Fq "$MARKER"; then
  log "Cron уже установлен, пропускаю"
else
  { printf '%s\n' "$EXISTING"; printf '%s\n' "$CRON_LINE"; } | remote 'crontab -'
  log "Cron добавлен: $CRON_LINE"
fi
log "Текущий crontab:"
remote 'crontab -l 2>/dev/null || true'
