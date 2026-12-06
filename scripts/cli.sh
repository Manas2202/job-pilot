#!/usr/bin/env bash
# Run the CLI inside the running container, e.g.  scripts/cli.sh list READY
cd "$(dirname "$0")/.." && docker compose exec app node dist/src/cli.js "$@"
