#!/usr/bin/env bash
# Запускается только в одноразовом контейнере образа backup, без сети/секретов.
set -Eeuo pipefail
umask 077
WORK=$(mktemp -d)
# Проверяем расписание поставляемого образа и соответствие времени владельца.
[[ $(cut -d ' ' -f 1-5 /etc/crontabs/root) == '0 7,9,13,15 * * *' ]]
for hour in 7 9 13 15; do
  local_hour=$(TZ=Asia/Qyzylorda date -d "2026-12-07 $hour:00:00 UTC" +%H)
  [[ "$local_hour" == "$((hour + 5))" ]]
done
trap 'su-exec postgres pg_ctl -D "$WORK/pg" -m immediate stop >/dev/null 2>&1 || true; rm -rf -- "$WORK"' EXIT
chmod 755 "$WORK"
mkdir "$WORK/pg" "$WORK/socket" "$WORK/bin" "$WORK/objects" /backup-input
chown postgres:postgres "$WORK/pg" "$WORK/socket"
su-exec postgres initdb -D "$WORK/pg" --auth=trust >/dev/null
su-exec postgres pg_ctl -D "$WORK/pg" -l "$WORK/pg/server.log" \
  -o "-k $WORK/socket -c listen_addresses=''" -w start >/dev/null
export PGHOST="$WORK/socket" PGUSER=postgres PGPASSWORD=test PGDATABASE=backup_test
createdb "$PGDATABASE"
psql -v ON_ERROR_STOP=1 -c "CREATE TABLE proof (id int PRIMARY KEY, value text); INSERT INTO proof VALUES (1, 'проверка');" >/dev/null
printf 'EXAMPLE=production\n' > /backup-input/production.env
printf 'EXAMPLE=backup\n' > /backup-input/backup.env
age-keygen -o "$WORK/identity" 2>/dev/null
export BACKUP_AGE_RECIPIENT
BACKUP_AGE_RECIPIENT=$(age-keygen -y "$WORK/identity")
export BACKUP_S3_ENDPOINT=https://s3.invalid BACKUP_S3_BUCKET=test-bucket BACKUP_S3_PREFIX=costumes/daily
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test BACKUP_STATE_DIR="$WORK/state" TEST_OBJECTS="$WORK/objects"

# Только транспорт S3 заменён локальным копированием; PostgreSQL/age/tar настоящие.
cat > "$WORK/bin/aws" <<'MOCK'
#!/bin/bash
set -euo pipefail
if [[ "${FAIL_UPLOAD:-}" == 1 ]]; then exit 42; fi
shift 6
[[ "$1 $2" == 's3 cp' ]]
src="$3"; dst="$4"
if [[ "$src" == s3://* ]]; then src="$TEST_OBJECTS/${src##*/}"; fi
if [[ "$dst" == s3://* ]]; then dst="$TEST_OBJECTS/${dst##*/}"; fi
cp "$src" "$dst"
if [[ "${CORRUPT_DOWNLOAD:-}" == 1 && "$4" != s3://* ]]; then printf broken >> "$dst"; fi
MOCK
chmod 755 "$WORK/bin/aws"
export PATH="$WORK/bin:$PATH"
bash /opt/backup/run.sh
bash /opt/backup/health.sh
files=("$WORK/objects/"*.age)
file="${files[0]##*/}"
key="$BACKUP_S3_PREFIX/$(date -u +%Y-%m-%d)/$file"
bash /opt/backup/unpack.sh "$key" "$WORK/identity" "$WORK/restored"
cmp /backup-input/production.env "$WORK/restored/production.env"
cmp /backup-input/backup.env "$WORK/restored/backup.env"
createdb restore_test
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges \
  --dbname=restore_test "$WORK/restored/database.dump"
[[ $(psql -d restore_test -Atc 'SELECT value FROM proof WHERE id=1') == 'проверка' ]]

expect_failure() {
  if "$@"; then echo 'Ожидалась ошибка.' >&2; exit 1; fi
}
marker=$(cat "$BACKUP_STATE_DIR/last-success")
expect_failure env FAIL_UPLOAD=1 bash /opt/backup/run.sh
expect_failure env CORRUPT_DOWNLOAD=1 bash /opt/backup/run.sh
[[ $(cat "$BACKUP_STATE_DIR/last-success") == "$marker" ]]
expect_failure env BACKUP_AGE_RECIPIENT=invalid bash /opt/backup/run.sh
expect_failure env PGDATABASE=missing_database bash /opt/backup/run.sh
expect_failure env BACKUP_S3_PREFIX=../other bash /opt/backup/run.sh
expect_failure bash /opt/backup/unpack.sh "$key" "$WORK/identity" "$WORK/restored"
age-keygen -o "$WORK/wrong-key" 2>/dev/null
expect_failure bash /opt/backup/unpack.sh "$key" "$WORK/wrong-key" "$WORK/wrong-restore"
exec 8>"$BACKUP_STATE_DIR/run.lock"
flock -n 8
expect_failure bash /opt/backup/run.sh
flock -u 8
printf '1\n' > "$BACKUP_STATE_DIR/last-success"
expect_failure bash /opt/backup/health.sh
date -u -d '17 hours ago' +%s > "$BACKUP_STATE_DIR/last-success"
bash /opt/backup/health.sh
date -u -d '19 hours ago' +%s > "$BACKUP_STATE_DIR/last-success"
expect_failure bash /opt/backup/health.sh
echo 'PASS: backup, download verification, encryption, restore to isolated DB, failure handling, lock, freshness.'
