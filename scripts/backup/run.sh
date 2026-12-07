#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
source "$(dirname "$0")/common.sh"

STAGE='проверка конфигурации'
UPLOADED=false
WORK_DIR=''
STATE_DIR="${BACKUP_STATE_DIR:-/var/lib/backup}"

cleanup() {
  [[ -z "$WORK_DIR" ]] || rm -rf -- "$WORK_DIR"
}

failure() {
  local code="$1" message
  trap - ERR
  message="Costumes: сбой бэкапа. Этап: $STAGE. Код: $code. Проверенная копия в S3: $UPLOADED."
  echo "$message" >&2
  if [[ -n "${BACKUP_TELEGRAM_BOT_TOKEN:-}" && -n "${BACKUP_TELEGRAM_CHAT_ID:-}" ]]; then
    local args=(--data-urlencode "chat_id=$BACKUP_TELEGRAM_CHAT_ID" --data-urlencode "text=$message")
    if [[ -n "${BACKUP_TELEGRAM_THREAD_ID:-}" ]]; then
      args+=(--data-urlencode "message_thread_id=$BACKUP_TELEGRAM_THREAD_ID")
    fi
    curl --fail --silent --show-error --connect-timeout 5 --max-time 20 \
      "${args[@]}" "https://api.telegram.org/bot${BACKUP_TELEGRAM_BOT_TOKEN}/sendMessage" >/dev/null \
      || echo 'Не удалось отправить уведомление Telegram.' >&2
  fi
  exit "$code"
}
trap cleanup EXIT
trap 'failure "$?"' ERR

mkdir -p "$STATE_DIR"
exec 9>"$STATE_DIR/run.lock"
if ! flock -n 9; then
  echo 'Другой бэкап уже выполняется.' >&2
  exit 75
fi
validate_storage
require_vars PGHOST PGUSER PGPASSWORD PGDATABASE BACKUP_AGE_RECIPIENT
export PGCONNECT_TIMEOUT=15
WORK_DIR=$(mktemp -d)
configure_aws
mkdir "$WORK_DIR/payload"

STAGE='создание дампа PostgreSQL'
pg_dump --format=custom --no-owner --no-privileges --lock-wait-timeout=60s \
  --file="$WORK_DIR/payload/database.dump"
test -s "$WORK_DIR/payload/database.dump"
pg_restore --list "$WORK_DIR/payload/database.dump" >/dev/null

STAGE='сбор конфигурации'
cp /backup-input/production.env "$WORK_DIR/payload/production.env"
cp /backup-input/backup.env "$WORK_DIR/payload/backup.env"
printf 'format=costumes-backup-v1\ncreated_utc=%s\npostgres_major=15\n' \
  "$(date -u +%FT%TZ)" > "$WORK_DIR/payload/manifest.txt"
(
  cd "$WORK_DIR/payload"
  sha256sum database.dump production.env backup.env manifest.txt > SHA256SUMS
)

STAGE='шифрование'
# Временные дамп/env доступны только root; ключ расшифровки на VPS не нужен.
tar -czf - -C "$WORK_DIR/payload" . \
  | age --recipient "$BACKUP_AGE_RECIPIENT" --output "$WORK_DIR/archive.tar.gz.age"
KEY="$BACKUP_S3_PREFIX/$(date -u +%Y-%m-%d)/costumes_$(date -u +%Y%m%dT%H%M%SZ)_$(cat /proc/sys/kernel/random/uuid).tar.gz.age"

STAGE='загрузка в S3'
s3 s3 cp "$WORK_DIR/archive.tar.gz.age" "s3://$BACKUP_S3_BUCKET/$KEY" --only-show-errors
STAGE='проверка скачанной копии'
s3 s3 cp "s3://$BACKUP_S3_BUCKET/$KEY" "$WORK_DIR/download.age" --only-show-errors
cmp "$WORK_DIR/archive.tar.gz.age" "$WORK_DIR/download.age"
UPLOADED=true
date -u +%s > "$STATE_DIR/last-success.tmp"
mv "$STATE_DIR/last-success.tmp" "$STATE_DIR/last-success"
echo "Бэкап загружен и проверен: $KEY"

# Уведомление о пропуске запуска отправляет внешний сервис, а не этот контейнер.
if [[ -n "${BACKUP_HEARTBEAT_URL:-}" ]]; then
  STAGE='отправка сигнала внешнему мониторингу'
  curl --fail --silent --show-error --connect-timeout 5 --max-time 20 \
    "$BACKUP_HEARTBEAT_URL" >/dev/null
fi
