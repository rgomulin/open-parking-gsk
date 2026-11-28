#!/usr/bin/env bash
# Ежедневный бэкап демо-стенда: PostgreSQL + данные MinIO.
# Запускается под opengsk-backend (через sudo-wrapper gsk-deploy или cron).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/srv/opengsk/backups}"
COMPOSE_FILE="${COMPOSE_FILE:-/srv/opengsk/app/docker-compose.prod.yml}"
MINIO_VOLUME="${MINIO_VOLUME:-opengsk_minio_data}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
RETENTION_WEEKS="${RETENTION_WEEKS:-4}"
TS="$(date +%Y%m%d-%H%M%S)"

[[ -f "$COMPOSE_FILE" ]] || { echo "ERROR: нет $COMPOSE_FILE" >&2; exit 1; }
mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"

# БД: дамп сжимается на лету, пароль берётся из окружения compose.
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U gsk_user -d gsk_parking | gzip > "$BACKUP_DIR/daily/db-$TS.sql.gz"

# MinIO: снимок именованного volume только для чтения.
docker run --rm \
  -v "$MINIO_VOLUME:/data:ro" \
  -v "$BACKUP_DIR/daily:/backup" \
  alpine:3.20 tar czf "/backup/minio-$TS.tar.gz" -C /data .

# Ротация: daily за RETENTION_DAYS дней, weekly — RETENTION_WEEKS копий.
find "$BACKUP_DIR/daily" -type f -mtime "+$RETENTION_DAYS" -delete
if [[ "$(date +%u)" == "7" ]]; then
  LATEST_DB="$(ls -1t "$BACKUP_DIR"/daily/db-*.sql.gz 2>/dev/null | head -n 1 || true)"
  LATEST_MINIO="$(ls -1t "$BACKUP_DIR"/daily/minio-*.tar.gz 2>/dev/null | head -n 1 || true)"
  [[ -n "$LATEST_DB" ]] && cp "$LATEST_DB" "$BACKUP_DIR/weekly/"
  [[ -n "$LATEST_MINIO" ]] && cp "$LATEST_MINIO" "$BACKUP_DIR/weekly/"
  find "$BACKUP_DIR/weekly" -type f -printf '%T@ %p\n' 2>/dev/null \
    | sort -rn | tail -n "+$((RETENTION_WEEKS + 1))" | cut -d' ' -f2- \
    | xargs -r rm -f
fi

echo "Готово: $BACKUP_DIR/daily/db-$TS.sql.gz"
