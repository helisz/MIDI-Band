#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="$SCRIPT_DIR/.venv"

echo "=== BAUHAUS BAND · MP3 → Multi-Track MIDI Converter Setup ==="

# 1. Ensure ffmpeg is installed (needed by Demucs & librosa to decode MP3/M4A)
if ! command -v ffmpeg >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "[1/3] Installing ffmpeg via Homebrew..."
    brew install ffmpeg
  else
    echo "ERROR: ffmpeg is required. Please install Homebrew (https://brew.sh) and run: brew install ffmpeg"
    exit 1
  fi
else
  echo "[1/3] ffmpeg found: $(command -v ffmpeg)"
fi

# 2. Choose a compatible Python (3.10 or 3.11 preferred for demucs + basic-pitch + onnxruntime)
PY_BIN=""
for candidate in python3.11 python3.10 /opt/homebrew/bin/python3.11 /opt/homebrew/bin/python3.10 /usr/local/bin/python3.11; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PY_BIN="$(command -v "$candidate")"
    break
  fi
done

if [ -z "$PY_BIN" ]; then
  if command -v brew >/dev/null 2>&1; then
    echo "[2/3] Installing python@3.11 via Homebrew (best compatibility for Demucs + Basic Pitch)..."
    brew install python@3.11
    PY_BIN="$(brew --prefix python@3.11)/bin/python3.11"
  else
    PY_BIN="$(command -v python3)"
    echo "WARNING: Using $PY_BIN. If pip install fails on Python 3.13+, install Python 3.11."
  fi
else
  echo "[2/3] Using Python: $PY_BIN ($("$PY_BIN" --version))"
fi

# 3. Create venv and install packages
echo "[3/3] Creating virtual environment and installing AI audio dependencies..."
"$PY_BIN" -m venv "$VENV_DIR"
"$VENV_DIR/bin/pip" install --upgrade pip setuptools wheel
"$VENV_DIR/bin/pip" install -r "$SCRIPT_DIR/requirements.txt"

echo ""
echo "Setup complete!"
echo "Try converting an MP3:"
echo "  $VENV_DIR/bin/python $SCRIPT_DIR/convert.py /path/to/song.mp3 --upload --folder Pop"
