#!/usr/bin/env bash
# Build and (re)start everything. Safe to re-run after every `git pull`.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "No .env here. Copy it from your laptop first."; exit 1; }
grep -qE '^DOMAIN=.+' .env || { echo "Set DOMAIN in .env (e.g. DOMAIN=jobs.example.com)"; exit 1; }

git pull --ff-only 2>/dev/null || true
docker compose up -d --build
# Keep the disk from filling up: drop replaced images and build cache older than 3 days.
docker image prune -f >/dev/null
docker builder prune -f --filter until=72h >/dev/null 2>&1 || true

echo "==> Waiting for the app to come up"
for i in $(seq 1 30); do
  if docker compose exec -T app node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    echo "    healthy"
    docker compose exec -T app node dist/src/cli.js validate
    echo "==> Live at https://$(grep -E '^DOMAIN=' .env | cut -d= -f2)"
    exit 0
  fi
  sleep 2
done
echo "App did not become healthy. Logs:"; docker compose logs --tail 80 app; exit 1
