#!/usr/bin/env bash
# Подготовка VPS к деплою бэкенда @gsk/api (Спринт 10).
#
# Режимы:
#   без аргументов   — применить настройку (root по локальному флагу + проверка бэкенда)
#   --check, --vps-report — только прочитать состояние VPS и вывести отчёт
#   --dry-run        — отчёт + план действий без изменений локально и на VPS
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
# Сгенерированный файл с выбранными портами перекрывает базовые значения из .env.local.
PORT_FILE="${VPS_PORT_FILE:-$(dirname "$ENV_FILE")/.env.ports.local}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[vps] %s\n' "$*"; }

usage() {
  cat <<'USAGE'
Использование: bootstrap-backend-user.sh [--check|--vps-report|--dry-run]

  (без аргументов)     применить настройку на VPS
  --check, --vps-report только прочитать состояние VPS и вывести отчёт
  --dry-run            отчёт + план действий, без изменений локально и на VPS
  --help               показать эту справку
USAGE
}

MODE=apply
[[ $# -le 1 ]] || die "Слишком много аргументов. См. --help"
case "${1:-}" in
  --check|--vps-report) MODE=check ;;
  --dry-run) MODE=dry-run ;;
  --help|-h) usage; exit 0 ;;
  '') ;;
  *) die "Неизвестный аргумент: $1. См. --help" ;;
esac

[[ -f "$ENV_FILE" ]] || die "Не найден $ENV_FILE. Скопируйте ${SCRIPT_DIR}/.env.local.example и заполните его."
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
if [[ -f "$PORT_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$PORT_FILE"
fi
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
VPS_API_PORT="${VPS_API_PORT:-3001}"
VPS_MINIO_PORT="${VPS_MINIO_PORT:-9000}"
VPS_PORT_SCAN_LIMIT="${VPS_PORT_SCAN_LIMIT:-20}"
VPS_PORT_STRATEGY="${VPS_PORT_STRATEGY:-auto}"

[[ -n "$VPS_HOST" ]] || die "Не задан VPS_HOST"
[[ -n "$VPS_BACKEND_KEY_PATH" ]] || die "Не задан VPS_BACKEND_KEY_PATH"
[[ "$VPS_BACKEND_USER" =~ ^[a-z_][a-z0-9_-]*\$?$ ]] || die "Некорректное имя VPS_BACKEND_USER: $VPS_BACKEND_USER"
[[ "$VPS_BASE_DIR" =~ ^/[A-Za-z0-9_./-]+$ ]] || die "Некорректный VPS_BASE_DIR: $VPS_BASE_DIR"
[[ "$COMPOSE_REL_PATH" =~ ^[A-Za-z0-9_./-]+$ ]] || die "Некорректный COMPOSE_REL_PATH: $COMPOSE_REL_PATH"
[[ "$VPS_SSH_PORT" =~ ^[0-9]+$ ]] || die "Некорректный VPS_SSH_PORT: $VPS_SSH_PORT"
for port_var in VPS_API_PORT VPS_MINIO_PORT; do
  port_value="${!port_var}"
  [[ "$port_value" =~ ^[0-9]+$ ]] || die "Некорректный $port_var: $port_value"
  (( port_value >= 1024 && port_value <= 65535 )) || die "$port_var вне диапазона 1024-65535: $port_value"
done
[[ "$VPS_PORT_SCAN_LIMIT" =~ ^[0-9]+$ ]] || die "Некорректный VPS_PORT_SCAN_LIMIT: $VPS_PORT_SCAN_LIMIT"
case "$VPS_PORT_STRATEGY" in
  auto|strict) ;;
  *) die "VPS_PORT_STRATEGY должен быть auto или strict" ;;
esac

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

# --- Локальный ключ бэкенда ---
if [[ "$MODE" == "apply" ]]; then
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
elif [[ -f "$BACKEND_KEY" && ! -f "$BACKEND_PUB" ]]; then
  log "ВНИМАНИЕ: нет $BACKEND_PUB (при обычном запуске он будет восстановлен)"
elif [[ ! -f "$BACKEND_KEY" && -f "$BACKEND_PUB" ]]; then
  log "ВНИМАНИЕ: есть $BACKEND_PUB без приватного ключа"
elif [[ ! -f "$BACKEND_KEY" && ! -f "$BACKEND_PUB" ]]; then
  log "ВНИМАНИЕ: локальная пара ключей отсутствует (в этом режиме не создаётся)"
fi

PUB_KEY=""
if [[ -f "$BACKEND_PUB" ]]; then
  PUB_KEY="$(head -n 1 "$BACKEND_PUB" | tr -d '\r')"
fi
if [[ "$MODE" == "apply" ]]; then
  [[ "$PUB_KEY" == ssh-* ]] || die "Не удалось прочитать публичный ключ из $BACKEND_PUB"
fi
# ssh склеивает аргументы удалённой команды пробелами, поэтому публичный ключ
# (с пробелами) передаём одним токеном в base64.
PUB_KEY_B64=""
if [[ -n "$PUB_KEY" ]]; then
  PUB_KEY_B64="$(printf '%s' "$PUB_KEY" | python3 -c 'import base64,sys; sys.stdout.write(base64.b64encode(sys.stdin.buffer.read()).decode())')"
fi
if [[ -f "$BACKEND_KEY" ]]; then
  check_key_perms "$BACKEND_KEY"
fi

if [[ "$USE_ROOT" == "true" ]]; then
  if [[ -f "$ROOT_KEY" ]]; then
    check_key_perms "$ROOT_KEY"
  elif [[ "$MODE" == "apply" ]]; then
    die "Не найден root-ключ: $ROOT_KEY"
  else
    log "ВНИМАНИЕ: нет root-ключа $ROOT_KEY — root-проверки будут пропущены"
  fi
fi

# Для отчёта используем root, если флаг включён и ключ есть; иначе бэкенд-юзера.
REPORT_SSH_USER="$VPS_BACKEND_USER"
REPORT_SSH_KEY="$BACKEND_KEY"
if [[ "$USE_ROOT" == "true" && -f "$ROOT_KEY" ]]; then
  REPORT_SSH_USER="$VPS_ROOT_USER"
  REPORT_SSH_KEY="$ROOT_KEY"
fi

# --- Выбор свободных портов на VPS (у чужого софта и БД порты могут быть заняты) ---
remote_choose_ports() {
  [[ -f "$REPORT_SSH_KEY" ]] || return 1
  ssh "${SSH_OPTS[@]}" -i "$REPORT_SSH_KEY" "${REPORT_SSH_USER}@${VPS_HOST}" 'bash -s' \
    -- "$VPS_API_PORT" "$VPS_MINIO_PORT" "$VPS_PORT_SCAN_LIMIT" "$VPS_PORT_STRATEGY" <<'REMOTE_PORTS'
set -uo pipefail
API_BASE="$1"
MINIO_BASE="$2"
LIMIT="$3"
STRATEGY="$4"

port_in_use() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -lnt 2>/dev/null | awk -v port=":$p" '$4 ~ port"$" {found=1} END{exit !found}'
    return $?
  fi
  if command -v netstat >/dev/null 2>&1; then
    netstat -lnt 2>/dev/null | awk -v port=":$p" '$4 ~ port"$" {found=1} END{exit !found}'
    return $?
  fi
  return 2
}

port_used_by_gsk() {
  local p="$1"
  command -v docker >/dev/null 2>&1 || return 1
  docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null \
    | grep -F 'opengsk' | grep -F ":${p}->" >/dev/null 2>&1
}

choose_port() {
  local base="$1" reserved="${2:-}" p last rc
  last=$((base + LIMIT - 1))
  for ((p=base; p<=last; p++)); do
    if (( p > 65535 )); then break; fi
    if [[ -n "$reserved" && "$p" == "$reserved" ]]; then continue; fi
    if port_used_by_gsk "$p"; then printf '%s' "$p"; return 0; fi
    port_in_use "$p"
    rc=$?
    case "$rc" in
      0) continue ;;
      1) printf '%s' "$p"; return 0 ;;
      2) printf '[port] нет ss/netstat — оставляем %s как есть\n' "$base" >&2; printf '%s' "$base"; return 0 ;;
    esac
  done
  return 1
}

API_PORT="$(choose_port "$API_BASE" "")" || {
  printf '[port] нет свободного порта для API в диапазоне %s-%s\n' "$API_BASE" "$((API_BASE + LIMIT - 1))" >&2
  exit 1
}
MINIO_PORT="$(choose_port "$MINIO_BASE" "$API_PORT")" || {
  printf '[port] нет свободного порта для MinIO в диапазоне %s-%s\n' "$MINIO_BASE" "$((MINIO_BASE + LIMIT - 1))" >&2
  exit 1
}
if [[ "$STRATEGY" == "strict" ]]; then
  if [[ "$API_PORT" != "$API_BASE" ]]; then
    printf '[port] strict: порт %s для API занят (выбран %s)\n' "$API_BASE" "$API_PORT" >&2
    exit 1
  fi
  if [[ "$MINIO_PORT" != "$MINIO_BASE" ]]; then
    printf '[port] strict: порт %s для MinIO занят (выбран %s)\n' "$MINIO_BASE" "$MINIO_PORT" >&2
    exit 1
  fi
fi
[[ "$API_PORT" == "$API_BASE" ]] || printf '[port] API: %s занят, выбран %s\n' "$API_BASE" "$API_PORT" >&2
[[ "$MINIO_PORT" == "$MINIO_BASE" ]] || printf '[port] MinIO: %s занят, выбран %s\n' "$MINIO_BASE" "$MINIO_PORT" >&2
printf 'API_PORT=%s\nMINIO_PORT=%s\n' "$API_PORT" "$MINIO_PORT"
REMOTE_PORTS
}

API_PORT="$VPS_API_PORT"
MINIO_PORT="$VPS_MINIO_PORT"
PORTS_SELECTED=false
if CHOSEN_PORTS="$(remote_choose_ports)"; then
  API_PORT="$(printf '%s\n' "$CHOSEN_PORTS" | sed -n 's/^API_PORT=//p' | head -n 1)"
  MINIO_PORT="$(printf '%s\n' "$CHOSEN_PORTS" | sed -n 's/^MINIO_PORT=//p' | head -n 1)"
  if [[ -n "$API_PORT" && -n "$MINIO_PORT" ]]; then
    PORTS_SELECTED=true
  else
    API_PORT="$VPS_API_PORT"
    MINIO_PORT="$VPS_MINIO_PORT"
    log "ВНИМАНИЕ: сервер не вернул выбранные порты — используем API=$API_PORT, MinIO=$MINIO_PORT"
  fi
else
  if [[ "$VPS_PORT_STRATEGY" == "strict" && "$MODE" == "apply" ]]; then
    die "Не удалось подтвердить порты на VPS (VPS_PORT_STRATEGY=strict)"
  fi
  log "ВНИМАНИЕ: не удалось проверить порты на VPS — используем API=$API_PORT, MinIO=$MINIO_PORT"
fi

# --- Отчёт о состоянии VPS (только чтение) ---
remote_report() {
  log "Собираю отчёт по VPS (под $REPORT_SSH_USER, без изменений)"
  if ssh "${SSH_OPTS[@]}" -i "$REPORT_SSH_KEY" "${REPORT_SSH_USER}@${VPS_HOST}" 'bash -s' \
    -- "$VPS_BACKEND_USER" "$VPS_BASE_DIR" "$COMPOSE_REL_PATH" "${PUB_KEY_B64:-__NO_PUB_KEY__}" "$MODE" "$API_PORT" "$MINIO_PORT" <<'REMOTE_REPORT'
set -uo pipefail
USER_NAME="$1"
BASE_DIR="$2"
COMPOSE_REL="$3"
PUB_KEY_ENC="$4"
if [[ "$PUB_KEY_ENC" == "__NO_PUB_KEY__" ]]; then
  PUB_KEY=""
else
  PUB_KEY="$(printf '%s' "$PUB_KEY_ENC" | base64 -d)"
fi
MODE="$5"
API_PORT="$6"
MINIO_PORT="$7"

OK_COUNT=0
MISSING_COUNT=0
WARN_COUNT=0
MISSING_LIST=""
CAN_ROOT=false
[[ "$(id -u)" == "0" ]] && CAN_ROOT=true

ok() { OK_COUNT=$((OK_COUNT + 1)); printf '[OK] %s\n' "$*"; }
warn() { WARN_COUNT=$((WARN_COUNT + 1)); printf '[WARN] %s\n' "$*"; }
miss() {
  local what="$1" action="${2:-}"
  MISSING_COUNT=$((MISSING_COUNT + 1))
  MISSING_LIST="${MISSING_LIST}\n  - ${what}"
  printf '[MISSING] %s\n' "$what"
  if [[ "$MODE" == "dry-run" && -n "$action" ]]; then
    printf '[PLAN] %s\n' "$action"
  fi
}

printf '=== VPS: система ===\n'
if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  ok "OS: ${PRETTY_NAME:-unknown}"
else
  miss "/etc/os-release" "проверить дистрибутив"
fi
ok "Kernel: $(uname -sr) / $(uname -m)"
ok "CPU cores: $(nproc 2>/dev/null || printf '?')"
ok "RAM: $(free -h 2>/dev/null | awk '/^Mem:/{print $2}' || printf '?')"
ok "Disk /: $(df -h / 2>/dev/null | tail -n 1 | awk '{print $2" total, "$4" free"}')"

TZ_NAME="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || printf 'unknown')"
if [[ "$TZ_NAME" == "Europe/Moscow" ]]; then
  ok "Timezone: $TZ_NAME"
else
  warn "Timezone: $TZ_NAME (для Cron нужна Europe/Moscow)"
fi
if command -v timedatectl >/dev/null 2>&1; then
  NTP_STATUS="$(timedatectl show -p NTP --value 2>/dev/null || printf 'unknown')"
  if [[ "$NTP_STATUS" == "yes" ]]; then ok "NTP: active"; else warn "NTP: $NTP_STATUS"; fi
fi

printf '=== VPS: ПО ===\n'
for tool in docker sudo curl cron tar gzip; do
  if command -v "$tool" >/dev/null 2>&1 || [[ -x "/usr/sbin/$tool" ]]; then
    ok "$tool: $(command -v "$tool" || printf '/usr/sbin/%s' "$tool")"
  else
    case "$tool" in
      docker) miss "Docker Engine" "установить Docker Engine 24+ из официального репозитория" ;;
      sudo)   miss "sudo" "apt install -y sudo" ;;
      curl)   miss "curl (healthcheck, диагностика)" "apt install -y curl" ;;
      cron)   miss "cron/systemd timer (бэкапы и напоминания)" "apt install -y cron" ;;
      *)      miss "$tool" "apt install -y $tool" ;;
    esac
  fi
done

# Фаервол может быть не ufw: проверяем распространённые альтернативы.
check_firewall() {
  local status count
  if command -v ufw >/dev/null 2>&1 || [[ -x /usr/sbin/ufw ]]; then
    if [[ "$CAN_ROOT" == "true" ]]; then
      status="$(ufw status 2>/dev/null | head -n 1)"
      if [[ "$status" =~ [Aa]ctive ]]; then
        ok "фаервол: ufw (active)"
      else
        warn "ufw установлен, но не активен (${status:-статус недоступен})"
      fi
    else
      ok "фаервол: ufw установлен (статус проверяется под root)"
    fi
    return 0
  fi
  if command -v firewall-cmd >/dev/null 2>&1 || [[ -x /usr/bin/firewall-cmd ]]; then
    if [[ "$CAN_ROOT" == "true" ]]; then
      status="$(firewall-cmd --state 2>/dev/null || printf 'unknown')"
      if [[ "$status" == "running" ]]; then
        ok "фаервол: firewalld (running)"
      else
        warn "firewalld установлен, но не запущен ($status)"
      fi
    else
      ok "фаервол: firewalld установлен (состояние проверяется под root)"
    fi
    return 0
  fi
  if command -v nft >/dev/null 2>&1 || [[ -x /usr/sbin/nft ]]; then
    if [[ "$CAN_ROOT" == "false" ]]; then
      ok "фаервол: nftables установлен (правила проверяются под root)"
    else
      count="$(nft list ruleset 2>/dev/null | wc -l | tr -d ' ')"
      if [[ "$count" =~ ^[0-9]+$ ]] && (( count > 0 )); then
        ok "фаервол: nftables (строк правил: $count)"
      else
        warn "nftables установлен, но набор правил пуст"
      fi
    fi
    return 0
  fi
  if command -v iptables >/dev/null 2>&1 || [[ -x /usr/sbin/iptables ]]; then
    if [[ "$CAN_ROOT" == "false" ]]; then
      ok "фаервол: iptables установлен (правила проверяются под root)"
    else
      count="$(iptables -S 2>/dev/null | wc -l | tr -d ' ')"
      if [[ "$count" =~ ^[0-9]+$ ]] && (( count > 3 )); then
        ok "фаервол: iptables (правил: $count)"
      else
        warn "iptables есть, но активных правил нет"
      fi
    fi
    return 0
  fi
  miss "фаервол (ufw / nftables / firewalld / iptables)" "установить ufw либо настроить уже стоящий nftables/firewalld; разрешить 22/80/443"
  return 1
}
check_firewall || true

if command -v docker >/dev/null 2>&1; then
  docker --version 2>/dev/null | sed 's/^/[OK] /' || true
  if docker compose version >/dev/null 2>&1; then
    ok "docker compose plugin: $(docker compose version --short 2>/dev/null || printf 'установлен')"
  else
    miss "docker compose plugin" "apt install -y docker-compose-plugin"
  fi
fi
if command -v caddy >/dev/null 2>&1; then
  ok "caddy: $(caddy version 2>/dev/null | head -n 1)"
  if command -v systemctl >/dev/null 2>&1; then
    CADDY_SVC="$(systemctl is-active caddy 2>/dev/null || printf 'unknown')"
    if [[ "$CADDY_SVC" == "active" ]]; then ok "caddy service: active"; else warn "caddy service: $CADDY_SVC"; fi
  fi
elif command -v docker >/dev/null 2>&1 && docker ps -a --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -qi caddy; then
  CADDY_CONT="$(docker ps -a --format '{{.Names}} {{.Status}}' 2>/dev/null | grep -i caddy | head -n 1)"
  ok "caddy в контейнере: ${CADDY_CONT:-найден}"
else
  miss "Caddy (обратный прокси и HTTPS)" "поднять контейнер caddy в docker-compose.prod.yml (80/443) или apt install caddy"
fi
if command -v fail2ban-client >/dev/null 2>&1; then
  ok "fail2ban-client: $(fail2ban-client --version 2>/dev/null | head -n 1)"
  if command -v systemctl >/dev/null 2>&1; then
    F2B_SVC="$(systemctl is-active fail2ban 2>/dev/null || printf 'unknown')"
    if [[ "$F2B_SVC" == "active" ]]; then ok "fail2ban service: active"; else warn "fail2ban service: $F2B_SVC"; fi
  fi
else
  warn "fail2ban не установлен (рекомендуется apt install -y fail2ban)"
fi
if command -v git >/dev/null 2>&1; then
  ok "git: $(git --version 2>/dev/null)"
else
  warn "git не установлен (нужен только при клонировании на сервере)"
fi

printf '=== VPS: SSH и пользователь ===\n'
SSHD_STATUS="unknown"
if command -v systemctl >/dev/null 2>&1; then
  SSHD_STATUS="$(systemctl is-active ssh 2>/dev/null || systemctl is-active sshd 2>/dev/null || printf 'unknown')"
fi
if [[ "$SSHD_STATUS" == "active" ]]; then ok "sshd: active"; else warn "sshd: $SSHD_STATUS"; fi
if command -v sshd >/dev/null 2>&1; then
  PRL="$(sshd -T 2>/dev/null | awk '$1=="permitrootlogin"{print $2}')"
  PA="$(sshd -T 2>/dev/null | awk '$1=="passwordauthentication"{print $2}')"
  ok "sshd: PermitRootLogin=${PRL:-unknown}, PasswordAuthentication=${PA:-unknown}"
else
  warn "sshd -T недоступен (нужны права root)"
fi

if id -u "$USER_NAME" >/dev/null 2>&1; then
  ok "user $USER_NAME: uid=$(id -u "$USER_NAME")"
  USER_HOME="$(getent passwd "$USER_NAME" | cut -d: -f6)"
  PASSWD_STATUS="$(passwd -S "$USER_NAME" 2>/dev/null | awk '{print $2}')"
  if [[ "$PASSWD_STATUS" == "L" || "$PASSWD_STATUS" == "NP" ]]; then
    ok "пароль пользователя заблокирован"
  else
    warn "пароль: ${PASSWD_STATUS:-unknown} (ожидается L)"
  fi
  if [[ -d "$USER_HOME/.ssh" ]]; then
    ok ".ssh: $(stat -c '%a %U:%G' "$USER_HOME/.ssh" 2>/dev/null)"
  else
    miss "$USER_HOME/.ssh" "создать $USER_HOME/.ssh с правами 0700"
  fi
  AUTH_KEYS="$USER_HOME/.ssh/authorized_keys"
  if [[ -f "$AUTH_KEYS" ]]; then
    ok "authorized_keys: $(stat -c '%a %U:%G' "$AUTH_KEYS" 2>/dev/null)"
    if [[ -n "$PUB_KEY" ]] && grep -Fqx -- "$PUB_KEY" "$AUTH_KEYS"; then
      ok "локальный pub-ключ установлен"
    elif [[ -n "$PUB_KEY" ]]; then
      miss "локальный pub-ключ в authorized_keys" "добавить публичный ключ пользователя $USER_NAME"
    else
      warn "нет локального pub-ключа — сравнение невозможно"
    fi
  else
    miss "authorized_keys" "создать файл и добавить публичный ключ"
  fi
else
  miss "пользователь $USER_NAME" "useradd -m -s /bin/bash $USER_NAME"
fi

printf '=== VPS: каталоги ===\n'
for d in app config backups logs data; do
  case "$d" in
    config|backups) expected=700 ;;
    *) expected=750 ;;
  esac
  if [[ -d "$BASE_DIR/$d" ]]; then
    actual="$(stat -c '%a' "$BASE_DIR/$d" 2>/dev/null || printf '?')"
    owner="$(stat -c '%U:%G' "$BASE_DIR/$d" 2>/dev/null || printf '?')"
    if [[ "$actual" == "$expected" ]]; then
      ok "dir $d: $actual $owner"
    else
      warn "dir $d: права $actual вместо $expected ($owner)"
    fi
  else
    miss "$BASE_DIR/$d" "создать каталог с владельцем $USER_NAME и правами $expected"
  fi
done

printf '=== VPS: деплой-контроль ===\n'
WRAPPER=/usr/local/sbin/opengsk-deploy
if [[ -f "$WRAPPER" ]]; then
  ok "wrapper: $(stat -c '%a %U:%G' "$WRAPPER" 2>/dev/null)"
else
  miss "$WRAPPER" "установить root-owned wrapper opengsk-deploy"
fi
SUDOERS=/etc/sudoers.d/opengsk-backend
if [[ -f "$SUDOERS" ]]; then
  ok "sudoers: $(stat -c '%a %U:%G' "$SUDOERS" 2>/dev/null)"
  if command -v visudo >/dev/null 2>&1; then
    if visudo -cf "$SUDOERS" >/dev/null 2>&1; then ok "sudoers: visudo OK"; else warn "sudoers: visudo нашёл ошибку"; fi
  else
    warn "visudo недоступен"
  fi
elif [[ "$(id -u)" == "0" ]]; then
  miss "$SUDOERS" "создать sudoers только на whitelist opengsk-deploy"
else
  warn "$SUDOERS не проверен (нет прав root)"
fi
if [[ "$(id -u)" != "0" ]] && command -v sudo >/dev/null 2>&1; then
  if sudo -n -l "$WRAPPER" >/dev/null 2>&1; then ok "sudo разрешает $WRAPPER"; else warn "sudo не разрешает $WRAPPER"; fi
fi

printf '=== VPS: ресурсы для Docker ===\n'
DOCKER_RESOURCES_OK=true
DOCKER_RESOURCES_WARN=false

DOCKER_ARCH="$(uname -m)"
case "$DOCKER_ARCH" in
  x86_64|amd64|aarch64|arm64) ok "архитектура: $DOCKER_ARCH" ;;
  *) warn "архитектура: $DOCKER_ARCH — Docker может быть недоступен"; DOCKER_RESOURCES_OK=false ;;
esac

KERNEL_MAJOR="$(uname -r | cut -d. -f1)"
if [[ "$KERNEL_MAJOR" =~ ^[0-9]+$ ]] && (( KERNEL_MAJOR >= 4 )); then
  ok "ядро: $(uname -r)"
else
  miss "ядро $(uname -r) слишком старое для Docker" "обновить ядро до 4.x+"
  DOCKER_RESOURCES_OK=false
fi

CPU_COUNT="$(nproc 2>/dev/null || printf '0')"
if [[ "$CPU_COUNT" =~ ^[0-9]+$ ]] && (( CPU_COUNT >= 2 )); then
  ok "CPU: $CPU_COUNT ядра"
elif [[ "$CPU_COUNT" =~ ^[0-9]+$ ]] && (( CPU_COUNT >= 1 )); then
  warn "CPU: $CPU_COUNT — мало для API + PostgreSQL + MinIO"
  DOCKER_RESOURCES_WARN=true
else
  warn "CPU: не удалось определить"
fi

MEM_MB="$(awk '/MemTotal:/{printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || printf '0')"
if [[ "$MEM_MB" =~ ^[0-9]+$ ]]; then
  if (( MEM_MB >= 4096 )); then
    ok "RAM: $MEM_MB MiB (норма >=4096)"
  elif (( MEM_MB >= 2048 )); then
    warn "RAM: $MEM_MB MiB — минимум для Docker, но мало для трёх сервисов; рекомендуется >=4096"
    DOCKER_RESOURCES_WARN=true
  else
    miss "RAM: $MEM_MB MiB — недостаточно для Docker и бэкенда" "увеличить память до 4 ГБ"
    DOCKER_RESOURCES_OK=false
  fi
else
  warn "RAM: не удалось определить"
fi

DISK_FREE_MB="$(df -m / 2>/dev/null | tail -n 1 | awk '{print $4}')"
if [[ "$DISK_FREE_MB" =~ ^[0-9]+$ ]]; then
  if (( DISK_FREE_MB >= 20480 )); then
    ok "свободно на /: $DISK_FREE_MB MiB"
  elif (( DISK_FREE_MB >= 10240 )); then
    warn "свободно на /: $DISK_FREE_MB MiB — мало для образов, volumes и бэкапов (норма >=20480)"
    DOCKER_RESOURCES_WARN=true
  else
    miss "свободно на /: $DISK_FREE_MB MiB — недостаточно" "расширить диск минимум до 30 ГБ"
    DOCKER_RESOURCES_OK=false
  fi
else
  warn "свободное место: не удалось определить"
fi

if [[ -d /run/systemd/system ]]; then
  ok "systemd: доступен"
else
  warn "systemd не найден — Docker использует другой init"
fi
if [[ -e /sys/fs/cgroup ]]; then
  if [[ -e /sys/fs/cgroup/cgroup.controllers ]]; then
    ok "cgroups: v2"
  else
    ok "cgroups: v1"
  fi
else
  miss "cgroups не смонтированы — Docker не запустится" "проверить загрузку ядра и /sys/fs/cgroup"
  DOCKER_RESOURCES_OK=false
fi
OVERLAY_MODULE="/lib/modules/$(uname -r)/kernel/fs/overlayfs/overlay.ko"
if grep -qi 'overlay' /proc/filesystems 2>/dev/null \
  || command -v modprobe >/dev/null 2>&1 || [[ -x /sbin/modprobe ]] \
  || [[ -f "$OVERLAY_MODULE" ]]; then
  ok "overlayfs: доступен (модуль может загрузиться при старте Docker)"
else
  warn "overlayfs недоступен — Docker будет использовать другой storage driver"
  DOCKER_RESOURCES_WARN=true
fi
if command -v iptables >/dev/null 2>&1 || command -v iptables-nft >/dev/null 2>&1 \
  || [[ -x /usr/sbin/iptables ]] || [[ -x /usr/sbin/iptables-nft ]]; then
  ok "iptables для Docker NAT: есть"
else
  miss "iptables не найден — Docker не сможет настроить NAT" "apt install -y iptables"
  DOCKER_RESOURCES_OK=false
fi

if [[ "$DOCKER_RESOURCES_OK" == "true" && "$DOCKER_RESOURCES_WARN" == "false" ]]; then
  ok "Ресурсов достаточно для Docker + API/PostgreSQL/MinIO"
elif [[ "$DOCKER_RESOURCES_OK" == "true" ]]; then
  warn "Ресурсов достаточно с оговорками — см. WARN выше"
else
  miss "Ресурсов недостаточно для полного стека" "увеличить CPU/RAM/диск либо упростить схему"
fi

printf '=== VPS: Docker и порты ===\n'
if command -v docker >/dev/null 2>&1; then
  if [[ "$CAN_ROOT" == "true" ]]; then
    if docker info >/dev/null 2>&1; then
      ok "docker daemon: active"
      ok "containers: $(docker ps -a --format '{{.Names}}' 2>/dev/null | wc -l | tr -d ' ')"
      ok "images: $(docker images --format '{{.Repository}}' 2>/dev/null | wc -l | tr -d ' ')"
      VOLUMES="$(docker volume ls --format '{{.Name}}' 2>/dev/null | grep -E 'gsk|postgres|minio' | tr '\n' ' ' || true)"
      if [[ -n "$VOLUMES" ]]; then ok "gsk-volumes: $VOLUMES"; else warn "gsk-volumes не найдены (создадутся при первом up)"; fi
    else
      miss "docker daemon не отвечает" "проверить Docker Engine"
    fi
  elif [[ -S /var/run/docker.sock || -S /run/docker.sock ]]; then
    ok "docker socket: есть (daemon проверяется под root)"
  else
    warn "docker socket не найден — daemon проверится под root"
  fi
fi
port_in_use() {
  local p="$1"
  ss -lnt 2>/dev/null | awk -v port=":$p" '$4 ~ port"$" {found=1} END{exit !found}'
}
port_used_by_gsk() {
  local p="$1"
  command -v docker >/dev/null 2>&1 || return 1
  docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null \
    | grep -F 'opengsk' | grep -F ":${p}->" >/dev/null 2>&1
}
if command -v ss >/dev/null 2>&1; then
  PORT_LIST="$(printf '%s\n' 22 80 443 "$API_PORT" "$MINIO_PORT" 5432 | sort -n -u | tr '\n' ' ')"
  for p in $PORT_LIST; do
    if port_in_use "$p"; then
      ok "port $p: listening"
    fi
  done
  if port_used_by_gsk "$API_PORT"; then
    ok "API port $API_PORT: занят нашим контейнером"
  elif port_in_use "$API_PORT"; then
    warn "API port $API_PORT: занят другим сервисом"
  else
    ok "API port $API_PORT: свободен"
  fi
  if port_used_by_gsk "$MINIO_PORT"; then
    ok "MinIO port $MINIO_PORT: занят нашим контейнером"
  elif port_in_use "$MINIO_PORT"; then
    warn "MinIO port $MINIO_PORT: занят другим сервисом"
  else
    ok "MinIO port $MINIO_PORT: свободен"
  fi
  PUBLIC_MINIO="$(ss -lnt 2>/dev/null | awk -v mp=":$MINIO_PORT" '$4 ~ mp"$" && $4 !~ /127\.0\.0\.1/ {print $4}')"
  if [[ -n "$PUBLIC_MINIO" ]]; then
    warn "MinIO слушается на внешних интерфейсах: $PUBLIC_MINIO — проверьте Caddy/ufw"
  else
    ok "MinIO не опубликован на всех интерфейсах"
  fi
  ok "PostgreSQL проекта не публикуется на хост — конфликт с чужим 5432 не мешает"
else
  warn "ss недоступен — проверить порты вручную"
fi

printf '=== ИТОГ ===\n'
printf 'OK=%s MISSING=%s WARN=%s\n' "$OK_COUNT" "$MISSING_COUNT" "$WARN_COUNT"
if (( MISSING_COUNT > 0 )); then
  printf 'Что нужно доустановить/настроить:%b\n' "$MISSING_LIST"
fi
printf 'Базовый набор: apt update && apt install -y sudo curl cron tzdata ca-certificates fail2ban\n'
printf 'Фаервол: не ставить ufw поверх активных nftables/firewalld/iptables; иначе apt install -y ufw\n'
printf 'Docker: официальный репозиторий Docker Engine 24+ + docker-compose-plugin\n'
printf 'HTTPS: Caddy на хосте (80/443); /api → 127.0.0.1:%s, files → 127.0.0.1:%s\n' "$API_PORT" "$MINIO_PORT"
printf 'Выбранные порты: API=%s, MinIO=%s; PostgreSQL не публикуется на хост\n' "$API_PORT" "$MINIO_PORT"
printf 'COMPOSE_REL: %s (проверить после появления docker-compose.prod.yml)\n' "$COMPOSE_REL"
if [[ "$MODE" == "dry-run" ]]; then
  printf 'Режим --dry-run: изменения на VPS НЕ выполнялись\n'
else
  printf 'Режим --check: изменения на VPS НЕ выполнялись\n'
fi
REMOTE_REPORT
  then
    :
  else
    log "ВНИМАНИЕ: удалённый отчёт недоступен — проверьте SSH и ключ $REPORT_SSH_KEY"
  fi
  if [[ ! -f "$REPORT_SSH_KEY" ]]; then
    printf '[MISSING] локальный ключ для отчёта: %s\n' "$REPORT_SSH_KEY"
  fi
}

# --- План локальных действий для --dry-run ---
print_local_plan() {
  printf '=== ЛОКАЛЬНАЯ МАШИНА: ПЛАН ===\n'
  if [[ -f "$BACKEND_KEY" && -f "$BACKEND_PUB" ]]; then
    printf '[OK] пара ключей уже есть: %s\n' "$BACKEND_KEY"
  elif [[ -f "$BACKEND_KEY" ]]; then
    printf '[PLAN] восстановить .pub из %s\n' "$BACKEND_KEY"
  elif [[ -f "$BACKEND_PUB" ]]; then
    printf '[MISSING] нет приватного ключа %s — деплой будет невозможен\n' "$BACKEND_KEY"
  else
    printf '[PLAN] сгенерировать ed25519-пару %s{,.pub}\n' "$BACKEND_KEY"
  fi
  if [[ "$USE_ROOT" == "true" ]]; then
    if [[ -f "$ROOT_KEY" ]]; then
      printf '[PLAN] однократное подключение под %s@%s\n' "$VPS_ROOT_USER" "$VPS_HOST"
    else
      printf '[MISSING] root-ключ %s — без него настройку не выполнить\n' "$ROOT_KEY"
    fi
  else
    printf '[PLAN] root не используется (USE_ROOT_ACCESS=false)\n'
  fi
  printf '[PLAN] порты: API=127.0.0.1:%s, MinIO=127.0.0.1:%s (Caddy остаётся на хосте)\n' "$API_PORT" "$MINIO_PORT"
  printf '[PLAN] создать пользователя %s (если его нет) и каталоги %s/{app,config,backups,logs,data}\n' "$VPS_BACKEND_USER" "$VPS_BASE_DIR"
  printf '[PLAN] установить pub-ключ в authorized_keys без дублей\n'
  printf '[PLAN] установить /usr/local/sbin/opengsk-deploy и sudoers opengsk-backend (whitelist команд)\n'
  printf '[PLAN] проверить вход под %s и sudo -n\n' "$VPS_BACKEND_USER"
  printf 'Режим --dry-run: изменения НЕ выполнялись\n'
}

# --- Однократная настройка под root (только в режиме apply) ---
remote_provision() {
  [[ -f "$ROOT_KEY" ]] || die "Не найден root-ключ: $ROOT_KEY"
  check_key_perms "$ROOT_KEY"
  log "Подключаюсь под $VPS_ROOT_USER для однократной настройки сервера"

  ssh "${SSH_OPTS[@]}" -i "$ROOT_KEY" "${VPS_ROOT_USER}@${VPS_HOST}" 'bash -s' \
    -- "$VPS_BACKEND_USER" "$VPS_BASE_DIR" "$COMPOSE_REL_PATH" "$PUB_KEY_B64" "$API_PORT" <<'REMOTE_SCRIPT'
set -euo pipefail
USER_NAME="$1"
BASE_DIR="$2"
COMPOSE_REL="$3"
PUB_KEY_ENC="$4"
API_PORT="$5"
PUB_KEY="$(printf '%s' "$PUB_KEY_ENC" | base64 -d)"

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
# Удаляем битые строки, оставшиеся после старой передачи ключа с пробелами.
sed -i -e '/^ssh-ed25519$/d' -e '/^ssh-rsa$/d' -e '/^ecdsa-sha2-nistp[0-9]*$/d' "$AUTH_KEYS"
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
# Caddy работает под другим пользователем: нужен traverse-доступ к статике,
# но не к config (там секреты).
chmod o+x "$BASE_DIR" "$BASE_DIR/app"
rlog "Каталоги готовы: config/backups — 0700, остальные с проходом для Caddy"

# Деплой под новым пользователем: только whitelist команд через root-owned wrapper.
command -v sudo >/dev/null 2>&1 || { echo 'ERROR: sudo не установлен — нужен для ограниченного деплоя' >&2; exit 1; }
WRAPPER=/usr/local/sbin/opengsk-deploy
WRAPPER_TMP="$(mktemp)"
cat > "$WRAPPER_TMP" <<'WRAPPER_EOF'
#!/bin/bash
set -eu
BASE_DIR='__BASE_DIR__'
COMPOSE_FILE="$BASE_DIR/app/docker-compose.prod.yml"
DEPLOY_ENV="$BASE_DIR/config/deploy.env"
ACTION="${1:-}"
case "$ACTION" in
  load)    docker load ;;
  pull)    docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" pull ;;
  up)      docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" up -d --remove-orphans ;;
  restart) docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" restart ;;
  ps)      docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" ps ;;
  logs)    docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" logs --tail 200 ;;
  prune-project) docker image prune -f --filter 'label=gsk.project=opengsk' ;;
  caddy-write)
    TARGET=/etc/caddy/opengsk.caddy
    CADDY=/etc/caddy/Caddyfile
    TMP="$(mktemp)"
    BACKUP=""
    BACKUP_CADDY=""
    cat > "$TMP"
    if [[ -f "$TARGET" ]]; then
      BACKUP="${TARGET}.bak.$(date +%Y%m%d-%H%M%S)"
      cp -a "$TARGET" "$BACKUP"
    fi
    install -m 0644 -o root -g root "$TMP" "$TARGET"
    rm -f "$TMP"
    # Нормализуем import: ровно одна строка на root-файл.
    TMP_CADDY="$(mktemp)"
    grep -v '^import .*opengsk\.caddy$' "$CADDY" > "$TMP_CADDY" || true
    if ! cmp -s "$TMP_CADDY" "$CADDY" || ! grep -Fxq "import $TARGET" "$CADDY"; then
      BACKUP_CADDY="${CADDY}.bak.$(date +%Y%m%d-%H%M%S)"
      cp -a "$CADDY" "$BACKUP_CADDY"
      cat "$TMP_CADDY" > "$CADDY"
      printf '\nimport %s\n' "$TARGET" >> "$CADDY"
    fi
    rm -f "$TMP_CADDY"
    if ! caddy validate --config "$CADDY" >/dev/null 2>&1; then
      if [[ -n "$BACKUP_CADDY" ]]; then cp -a "$BACKUP_CADDY" "$CADDY"; fi
      if [[ -n "$BACKUP" ]]; then cp -a "$BACKUP" "$TARGET"; else rm -f "$TARGET"; fi
      echo 'ERROR: caddy validate не прошёл, изменения откатаны' >&2
      exit 1
    fi
    systemctl reload caddy
    echo "gsk-deploy: Caddy-блок записан от root ($TARGET)"
    ;;
  caddy-include)
    CADDY=/etc/caddy/Caddyfile
    IMPORT_FILE=/etc/caddy/opengsk.caddy
    [[ -f "$IMPORT_FILE" ]] || { echo "ERROR: нет $IMPORT_FILE" >&2; exit 1; }
    # Старый файл в каталоге бэкенд-юзера больше не используется.
    rm -f "$BASE_DIR/app/caddy/opengsk.caddy" 2>/dev/null || true
    BACKUP=""
    CHANGED=false
    if grep -q '^# BEGIN opengsk$' "$CADDY"; then
      BACKUP="${CADDY}.bak.$(date +%Y%m%d-%H%M%S)"
      cp -a "$CADDY" "$BACKUP"
      sed -i '/^# BEGIN opengsk$/,/^# END opengsk$/d' "$CADDY"
      CHANGED=true
    fi
    TMP_CADDY="$(mktemp)"
    grep -v '^import .*opengsk\.caddy$' "$CADDY" > "$TMP_CADDY" || true
    if ! cmp -s "$TMP_CADDY" "$CADDY" || ! grep -Fxq "import $IMPORT_FILE" "$CADDY"; then
      if [[ -z "$BACKUP" ]]; then
        BACKUP="${CADDY}.bak.$(date +%Y%m%d-%H%M%S)"
        cp -a "$CADDY" "$BACKUP"
      fi
      cat "$TMP_CADDY" > "$CADDY"
      printf '\nimport %s\n' "$IMPORT_FILE" >> "$CADDY"
      CHANGED=true
    fi
    rm -f "$TMP_CADDY"
    if [[ "$CHANGED" == "true" ]]; then
      if ! caddy validate --config "$CADDY" >/dev/null 2>&1; then
        cp -a "$BACKUP" "$CADDY"
        echo 'ERROR: caddy validate не прошёл, конфиг откатан' >&2
        exit 1
      fi
      systemctl reload caddy
      echo "gsk-deploy: import добавлен, Caddyfile перезагружен"
    else
      echo 'gsk-deploy: import уже есть, изменений нет'
    fi
    ;;
  admin-init)
    EMAIL="${2:-}"
    if [[ -z "$EMAIL" ]]; then echo 'ERROR: нужен ADMIN_EMAIL' >&2; exit 1; fi
    docker compose --env-file "$DEPLOY_ENV" -f "$COMPOSE_FILE" exec -T \
      -e ADMIN_EMAIL="$EMAIL" \
      api pnpm exec tsx prisma/create-admin.ts
    ;;
  health)  curl -fsS http://127.0.0.1:__API_PORT__/api/health ;;
  *) echo 'Usage: opengsk-deploy {load|pull|up|restart|ps|logs|prune-project|caddy-write|caddy-include|admin-init <email>|health}' >&2; exit 2 ;;
esac
WRAPPER_EOF
sed -i -e "s|__BASE_DIR__|$BASE_DIR|g" -e "s|__API_PORT__|$API_PORT|g" "$WRAPPER_TMP"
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
    -- "$VPS_BASE_DIR" "$PUB_KEY_B64" <<'REMOTE_VERIFY'
set -euo pipefail
BASE_DIR="$1"
PUB_KEY="$(printf '%s' "$2" | base64 -d)"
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

save_ports() {
  [[ "$PORTS_SELECTED" == "true" ]] || return 0
  cat > "$PORT_FILE" <<EOF
# Сгенерировано bootstrap-backend-user.sh — не редактировать вручную.
# Удалите файл, чтобы выбрать порты заново на основе .env.local.
VPS_API_PORT=$API_PORT
VPS_MINIO_PORT=$MINIO_PORT
EOF
  chmod 600 "$PORT_FILE"
  log "Порты сохранены в $PORT_FILE: API=$API_PORT, MinIO=$MINIO_PORT"
}

case "$MODE" in
  apply)
    save_ports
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
    ;;
  check|dry-run)
    remote_report
    if [[ "$MODE" == "dry-run" ]]; then
      print_local_plan
    fi
    ;;
esac
