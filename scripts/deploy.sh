#!/usr/bin/env bash
# Build the production images here, ship them to the server over Tailscale, and restart the stack.
# The server has 1 GB of RAM and cannot run `next build` itself.
# Usage: scripts/deploy.sh [ssh-host]   (default: ubuntu@job-center-vnc)
set -euo pipefail
HOST="${1:-ubuntu@job-center-vnc}"
DIR="job-command-center"
COMPOSE="docker compose -f docker-compose.prod.yml"
cd "$(dirname "$0")/.."

echo "==> Building images locally"
docker build --target migrate -t job-center-migrate:latest .
docker build --target runner  -t job-center-app:latest .

echo "==> Shipping images to $HOST"
docker save job-center-migrate:latest job-center-app:latest | gzip | ssh "$HOST" 'gunzip | docker load'

echo "==> Updating code and restarting on $HOST"
ssh "$HOST" "cd $DIR && git pull --ff-only && $COMPOSE up -d --no-build && docker image prune -f >/dev/null && $COMPOSE ps"
