#!/usr/bin/env bash
# Создаёт первого ADMIN в уже поднятом стеке. Пароль генерируется локально
# и передаётся в контейнер только через stdin; в Git не попадает.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${ROOT_DIR}/scripts/vps/.env.local}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[admin] %s\n' "$*"; }
usage() {
  cat <<'USAGE'
Использование: scripts/create-admin.sh

Переменные окружения:
  ADMIN_EMAIL     email/admin (по умолчанию admin@opengsk.ru)
  ADMIN_PASSWORD  если задан — используется, иначе генерируется случайный
USAGE
}

case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  '') ;;
  *) die "Неизвестный аргумент: $1. См. --help" ;;
esac

[[ -f "$ENV_FILE" ]] || die "Нет $ENV_FILE"
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

VPS_HOST="${VPS_HOST:-}"
VPS_BACKEND_USER="${VPS_BACKEND_USER:-opengsk-backend}"
VPS_BACKEND_KEY_PATH="${VPS_BACKEND_KEY_PATH:-}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@opengsk.ru}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -n "$VPS_BACKEND_KEY_PATH" ]] || die "Не задан VPS_BACKEND_KEY_PATH"
[[ "$ADMIN_EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "Некорректный ADMIN_EMAIL: $ADMIN_EMAIL"
command -v openssl >/dev/null 2>&1 || die "Нужен openssl"

expand_path() {
  local p="$1"
  if [[ "$p" == "~" ]]; then printf '%s' "$HOME"
  elif [[ "${p:0:1}" == '~' && "${p:1:1}" == '/' ]]; then printf '%s' "$HOME/${p:2}"
  else printf '%s' "$p"; fi
}
KEY="$(expand_path "$VPS_BACKEND_KEY_PATH")"
[[ -f "$KEY" ]] || die "Нет приватного ключа: $KEY"

PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -base64 18)}"
SSH_OPTS=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -i "$KEY")

log "Создаю ADMIN $ADMIN_EMAIL на $VPS_HOST (без root)"
# shellcheck disable=SC2029
printf '%s\n' "$PASSWORD" | ssh "${SSH_OPTS[@]}" \
  "${VPS_BACKEND_USER}@${VPS_HOST}" \
  "sudo -n /usr/local/sbin/opengsk-deploy admin-init '${ADMIN_EMAIL}'"

cat <<EOF
------------------------------------------------------------
Логин:    ${ADMIN_EMAIL}
Пароль:   ${PASSWORD}
Сохраните пароль сейчас — он больше не будет показан.
------------------------------------------------------------
EOF
