#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
source "$(dirname "$0")/common.sh"

if [[ $# != 3 ]]; then
  echo 'Использование: unpack.sh <полный ключ S3> <age identity файл> <новый каталог вывода>' >&2
  exit 2
fi
KEY="$1"
IDENTITY="$2"
DEST="$3"
validate_storage
[[ "$KEY" == "$BACKUP_S3_PREFIX/"* && "$KEY" == *.tar.gz.age && "$KEY" != *'..'* ]] || {
  echo 'Ключ должен принадлежать BACKUP_S3_PREFIX и иметь суффикс .tar.gz.age.' >&2; exit 2;
}
test -s "$IDENTITY"
# Не перезаписываем существующие файлы и не восстанавливаем БД автоматически.
mkdir -m 700 -- "$DEST"
WORK_DIR=$(mktemp -d)
trap 'rm -rf -- "$WORK_DIR"' EXIT
configure_aws
s3 s3 cp "s3://$BACKUP_S3_BUCKET/$KEY" "$WORK_DIR/archive.age" --only-show-errors
age --decrypt --identity "$IDENTITY" --output "$WORK_DIR/archive.tar.gz" "$WORK_DIR/archive.age"
# Распаковываем только ожидаемые обычные файлы; отклоняем ссылки и лишние пути.
expected=$(printf '%s\n' './' './SHA256SUMS' './backup.env' './database.dump' './manifest.txt' './production.env' | sort)
actual=$(tar -tzf "$WORK_DIR/archive.tar.gz" | sort)
[[ "$actual" == "$expected" ]]
if tar -tvzf "$WORK_DIR/archive.tar.gz" | cut -c1 | grep -qvE '^[-d]$'; then
  echo 'Архив содержит ссылки или специальные файлы.' >&2; exit 2
fi
tar -xzf "$WORK_DIR/archive.tar.gz" -C "$WORK_DIR" \
  ./database.dump ./production.env ./backup.env ./manifest.txt ./SHA256SUMS
(
  cd "$WORK_DIR"
  # Фиксированный список файлов исключает чтение произвольных путей из manifest.
  [[ $(wc -l < SHA256SUMS) -eq 4 ]]
  grep -Eq '^format=costumes-backup-v1$' manifest.txt
  sha256sum database.dump production.env backup.env manifest.txt > expected-sums
  cmp SHA256SUMS expected-sums
  pg_restore --list database.dump >/dev/null
)
cp "$WORK_DIR/"{database.dump,production.env,backup.env,manifest.txt,SHA256SUMS} "$DEST/"
echo "Архив проверен и распакован в $DEST. База данных не изменена."
