#!/usr/bin/env bash

require_vars() {
  local name
  for name in "$@"; do
    if [[ -z "${!name:-}" ]]; then
      echo "Не задана переменная $name." >&2
      return 2
    fi
  done
}

validate_storage() {
  require_vars BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
  BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET#s3://}"
  BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET%/}"
  [[ "$BACKUP_S3_BUCKET" =~ ^[a-z0-9][a-z0-9.-]+[a-z0-9]$ ]] || {
    echo 'Некорректное имя BACKUP_S3_BUCKET.' >&2; return 2;
  }
  [[ "$BACKUP_S3_ENDPOINT" =~ ^https://[^/@?#]+/?$ ]] || {
    echo 'BACKUP_S3_ENDPOINT должен быть HTTPS URL без пути и учётных данных.' >&2; return 2;
  }
  BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-costumes/daily}"
  [[ "$BACKUP_S3_PREFIX" =~ ^[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*$ ]] || {
    echo 'Некорректный BACKUP_S3_PREFIX.' >&2; return 2;
  }
  export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"
  export AWS_EC2_METADATA_DISABLED=true AWS_PAGER='' AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=3
}

s3() {
  aws --endpoint-url "$BACKUP_S3_ENDPOINT" --cli-connect-timeout 10 --cli-read-timeout 120 "$@"
}

configure_aws() {
  export AWS_CONFIG_FILE="$WORK_DIR/aws-config"
  # Path style подходит для S3-совместимого PS Cloud, не зависит от DNS бакета.
  printf '[default]\ns3 =\n    addressing_style = path\n' > "$AWS_CONFIG_FILE"
}
