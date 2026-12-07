#!/usr/bin/env bash
set -euo pipefail
read -r last < "${BACKUP_STATE_DIR:-/var/lib/backup}/last-success"
[[ "$last" =~ ^[0-9]+$ ]]
age_seconds=$(( $(date -u +%s) - last ))
# Самый длинный перерыв 20:00 → 12:00 = 16 часов, плюс запас 2 часа.
(( age_seconds >= 0 && age_seconds < 18 * 3600 ))
