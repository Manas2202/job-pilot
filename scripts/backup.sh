#!/usr/bin/env bash
# Nightly backup of the Atlas database (the free tier has no backups of its own). Keeps the last 14.
# Add to crontab (crontab -e):
#   30 3 * * * /home/<you>/job-pilot/scripts/backup.sh >> /home/<you>/job-pilot-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
MONGO_URI=$(grep -E '^MONGO_URI=' .env | cut -d= -f2-)
mkdir -p backups
file="backups/jobpilot-$(date +%F).archive.gz"
docker run --rm mongo:7 mongodump --uri "$MONGO_URI" --archive --gzip > "$file"
ls -1t backups/jobpilot-*.archive.gz | tail -n +15 | xargs -r rm -f
echo "$(date -Is) backup ok: $file ($(du -h "$file" | cut -f1))"
# Restore: docker run --rm -i mongo:7 mongorestore --uri "$MONGO_URI" --archive --gzip --drop < backups/<file>
