#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKSPACE_DIR="${ROOT_DIR}/workspace"

echo "1/3 Starting PostgreSQL 16..."
docker compose -f "${WORKSPACE_DIR}/docker-compose.yml" up -d db --wait

echo "2/3 Applying database migrations..."
(
  cd "${WORKSPACE_DIR}/backend"
  PYTHONPATH=. DATABASE_URL="postgresql://postgres:dev@127.0.0.1:5432/openagents_workspace" \
    .venv/bin/alembic upgrade head
)

echo "3/3 Starting AI Multiplex backend (port 8000) and frontend (port 3000)..."
(
  cd "${WORKSPACE_DIR}/backend"
  ALLOW_SELF_HOSTED_TEAM=true \
  WORKSPACE_SESSION_SECRET="${WORKSPACE_SESSION_SECRET:-dev-self-hosted-session-secret}" \
  PYTHONPATH=. \
  DATABASE_URL="postgresql://postgres:dev@127.0.0.1:5432/openagents_workspace" \
  AUTH_MODE=workspace_token \
  IDENTITY_MODE=standalone \
  CORS_ORIGINS="http://localhost:3000" \
    .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 &
  BACKEND_PID=$!
  trap 'kill ${BACKEND_PID} 2>/dev/null || true' EXIT

  cd "${WORKSPACE_DIR}/frontend"
  NEXT_PUBLIC_API_URL=/wsapi \
  WORKSPACE_DEV_API_TARGET="http://127.0.0.1:8000" \
  NEXT_PUBLIC_SELF_HOSTED=true \
    npm run start
)
