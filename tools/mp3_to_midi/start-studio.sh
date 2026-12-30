#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-5174}"

if [ -x "$SCRIPT_DIR/.venv/bin/python" ]; then
  PY_BIN="$SCRIPT_DIR/.venv/bin/python"
else
  PY_BIN="$(command -v python3)"
fi

exec "$PY_BIN" "$SCRIPT_DIR/studio_server.py" --port "$PORT" "$@"
