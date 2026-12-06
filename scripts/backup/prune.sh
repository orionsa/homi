#!/usr/bin/env bash
# Which backup copies to delete so the newest 30 remain (spec 001, T036:
# AC-6.2). Used by .github/workflows/backup.yml after each upload.
#
# Reads the backup folder's file names on standard input, one per line (as
# `rclone lsf` prints them), and prints the names to delete, oldest last.
# Only backup copies count: names like homi-prod-2026-12-06T003012Z.tar.gz.age.
# Anything else in the folder is never listed, so never deleted. The names
# start with the date and time in UTC, so sorting by name sorts by age.
#
# Usage: rclone lsf homi-drive:homi-backups | scripts/backup/prune.sh

set -euo pipefail

KEEP=30
BACKUP_NAME='^homi-prod-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z\.tar\.gz\.age$'

# grep exits with 1 when nothing matches (an empty folder), which is fine,
# and with 2 on a real error, which stops the script.
backup_copies() {
  grep -E "$BACKUP_NAME" || test $? -eq 1
}

backup_copies | sort -r | tail -n +"$((KEEP + 1))"
