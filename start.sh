#!/bin/sh
set -e

# Start Rust Axum backend internally on 127.0.0.1:8080
HOST=127.0.0.1 PORT=8080 /usr/local/bin/monsoon-backend &
BACKEND_PID=$!

# Start Next.js standalone server on Render's $PORT (default 3000)
export BACKEND_INTERNAL_URL="http://127.0.0.1:8080"
export HOSTNAME="0.0.0.0"
export PORT="${PORT:-3000}"

trap 'kill "$BACKEND_PID" 2>/dev/null || true' EXIT INT TERM
exec node /app/frontend/server.js
