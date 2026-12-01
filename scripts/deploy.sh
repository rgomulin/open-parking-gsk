#!/usr/bin/env bash
# Деплой без registry: локальная сборка → docker save → SSH → docker load на VPS.
# Все удалённые операции идут под opengsk-backend через sudo-wrapper (без root).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${VPS_ENV_FILE:-${ROOT_DIR}/scripts/vps/.env.local}"
PORT_FILE="${VPS_PORT_FILE:-${ROOT_DIR}/scripts/vps/.env.ports.local}"
VPS_HOST=""
VPS_BACKEND_USER=""

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[deploy] %s\n' "$*"; }
usage() {
  cat <<'USAGE'
Использование: scripts/deploy.sh [--demo|--real] [tag]

  --demo  демо-база: seed, hourly reset по cron, бейдж и таймер в шапке
  --real  боевой режим: без seed и cron (по умолчанию)
  tag     тег образа (по умолчанию короткий хеш HEAD)
USAGE
}

MODE=real
TAG=""
for arg in "$@"; do
  case "$arg" in
    --demo) MODE=demo ;;
    --real) MODE=real ;;
    --help|-h) usage; exit 0 ;;
    *)
      if [[ -z "$TAG" ]]; then
        TAG="$arg"
      else
        die "Слишком много тегов: $arg"
      fi
      ;;
  esac
done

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
WEB_ORIGIN="${DEPLOY_WEB_ORIGIN:-https://opengsk.ru}"
DEPLOY_PLATFORM="${DEPLOY_PLATFORM:-linux/amd64}"
VPS_API_PORT="${VPS_API_PORT:-3001}"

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

TAG="${TAG:-$(git -C "$ROOT_DIR" rev-parse --short HEAD)}"
API_IMAGE="opengsk-api:${TAG}"
TMP_DIR="$(mktemp -d /private/var/folders/sg/3dncfkvn52dbxhltlvhkxj380000gn/T/opencode/deploy.XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

SSH_OPTS=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -i "$BACKEND_KEY")
# shellcheck disable=SC2029
remote() { ssh "${SSH_OPTS[@]}" "${VPS_BACKEND_USER}@${VPS_HOST}" "$@"; }

log "Проверяю конфигурацию на сервере"
remote "test -f '$VPS_BASE_DIR/config/.env' && test -f '$VPS_BASE_DIR/config/deploy.env' \
  || { echo 'ERROR: нет config/.env или config/deploy.env' >&2; exit 1; }"

DEMO_VALUE=false
[[ "$MODE" == "demo" ]] && DEMO_VALUE=true
log "Режим деплоя: $MODE (DEMO_MODE=$DEMO_VALUE)"
remote "if grep -q '^DEMO_MODE=' '$VPS_BASE_DIR/config/.env'; then \
  sed -i 's|^DEMO_MODE=.*|DEMO_MODE=${DEMO_VALUE}|' '$VPS_BASE_DIR/config/.env'; \
else \
  printf 'DEMO_MODE=${DEMO_VALUE}\n' >> '$VPS_BASE_DIR/config/.env'; \
fi"

log "Собираю API-образ $API_IMAGE для $DEPLOY_PLATFORM"
build_api_image() {
  local attempt=1
  local max_attempts=3
  while [[ $attempt -le $max_attempts ]]; do
    log "Попытка сборки API-образа $attempt/$max_attempts"
    if ! docker buildx version >/dev/null 2>&1; then
      die "Docker Buildx недоступен — без него сборка multi-platform образа невозможна"
    fi
    BUILDER="$(docker buildx ls 2>/dev/null | awk '/\*/{sub(/\*/, "", $1); print $1; exit}')"
    BUILDER="${BUILDER:-colima}"
    # Между попытками очищаем кэш buildkit, чтобы сбросить зависший RPC-контекст.
    if [[ $attempt -gt 1 ]]; then
      docker buildx prune -f >/dev/null 2>&1 || true
      sleep 3
    fi
    if docker buildx build --builder "$BUILDER" --platform "$DEPLOY_PLATFORM" \
      --load -f "$ROOT_DIR/Dockerfile.api" -t "$API_IMAGE" "$ROOT_DIR"; then
      return 0
    fi
    log "buildx завершился с ошибкой (попытка $attempt/$max_attempts)"
    attempt=$((attempt + 1))
    sleep 5
  done
  return 1
}
build_api_image || die "Не удалось собрать API-образ $API_IMAGE после $max_attempts попыток"

log "Собираю статику веба"
build_web() {
  local attempt=1
  local max_attempts=3
  while [[ $attempt -le $max_attempts ]]; do
    log "Попытка сборки веба $attempt/$max_attempts"
    if [[ "$MODE" == "demo" ]]; then
      if VITE_API_URL="${WEB_ORIGIN}/api" VITE_DEMO_BADGE=true pnpm --filter @gsk/web build; then
        return 0
      fi
    else
      if VITE_API_URL="${WEB_ORIGIN}/api" pnpm --filter @gsk/web build; then
        return 0
      fi
    fi
    log "Сборка веба не удалась (попытка $attempt/$max_attempts)"
    attempt=$((attempt + 1))
    sleep 5
  done
  return 1
}
build_web || die "Не удалось собрать веб-статику после $max_attempts попыток"
[[ -d "$ROOT_DIR/apps/web/dist" ]] || die "Не собрался apps/web/dist"

log "Копирую compose и статику"
remote "mkdir -p '$VPS_BASE_DIR/app/web/dist'"
scp "${SSH_OPTS[@]}" "$ROOT_DIR/docker-compose.prod.yml" \
  "${VPS_BACKEND_USER}@${VPS_HOST}:${VPS_BASE_DIR}/app/docker-compose.prod.yml"
tar -C "$ROOT_DIR/apps/web/dist" -czf "$TMP_DIR/web.tar.gz" .
remote "tar -xzf - -C '$VPS_BASE_DIR/app/web/dist'" < "$TMP_DIR/web.tar.gz"

log "Отправляю образ через docker save / docker load"
docker save "$API_IMAGE" | gzip > "$TMP_DIR/api.tar.gz"
API_SIZE="$(stat -f '%z' "$TMP_DIR/api.tar.gz" 2>/dev/null || stat -c '%s' "$TMP_DIR/api.tar.gz")"
log "Размер архива: $(( API_SIZE / 1048576 )) MiB"

# Потоково отдаём архив в ssh, печатая прогресс в stderr.
python3 - "$TMP_DIR/api.tar.gz" "$API_SIZE" <<'PY' | remote "sudo -n /usr/local/sbin/opengsk-deploy load"
import sys
import time

path, total = sys.argv[1], int(sys.argv[2])
sent = 0
start = time.time()
last = 0.0


def fmt(seconds: float) -> str:
    seconds = max(0, int(seconds))
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


with open(path, "rb") as archive:
    while True:
        chunk = archive.read(1024 * 1024)
        if not chunk:
            break
        sys.stdout.buffer.write(chunk)
        sys.stdout.buffer.flush()
        sent += len(chunk)
        now = time.time()
        if now - last >= 1 or sent == total:
            rate = sent / max(now - start, 0.001)
            eta = (total - sent) / rate if rate > 0 else 0
            print(
                f"\r[deploy] отправлено {sent / 1048576:.1f}/{total / 1048576:.1f} MiB, ETA {fmt(eta)}",
                file=sys.stderr,
                end="",
                flush=True,
            )
            last = now
print(file=sys.stderr)
PY

log "Образ загружен на VPS"

log "Выставляю API_TAG=$TAG и поднимаю стек"
remote "sed -i 's|^API_TAG=.*|API_TAG=${TAG}|' '$VPS_BASE_DIR/config/deploy.env'"
remote "sudo -n /usr/local/sbin/opengsk-deploy up"
remote "sudo -n /usr/local/sbin/opengsk-deploy prune-project"

log "Проверка health (до 60 секунд)"
HEALTH_OK=false
for _ in $(seq 1 30); do
  if remote "sudo -n /usr/local/sbin/opengsk-deploy health" >/dev/null 2>&1; then
    HEALTH_OK=true
    break
  fi
  sleep 2
done
[[ "$HEALTH_OK" == "true" ]] || die "API не ответил на /api/health за 60 секунд"
log "health OK"

if [[ "$MODE" == "demo" ]]; then
  log "Применяю демо-seed через /api/demo/reset"
  SEED_OK=false
  for _ in $(seq 1 10); do
    if remote "curl -fsS -X POST http://127.0.0.1:${VPS_API_PORT}/api/demo/reset" >/dev/null 2>&1; then
      SEED_OK=true
      break
    fi
    sleep 3
  done
  [[ "$SEED_OK" == "true" ]] || die "Не удалось применить демо-seed"
  log "Демо-seed применён"
  "${ROOT_DIR}/scripts/setup-demo-cron.sh"
else
  log "Боевой режим: seed и cron не нужны; создайте ADMIN через scripts/create-admin.sh"
fi

log "Готово. Tar-архивы удалены локально; на VPS они не сохранялись."
