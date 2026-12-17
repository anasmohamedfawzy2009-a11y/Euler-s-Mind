#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [[ "$(id -u)" == 0 ]]; then
  echo "Run bash install.sh from your normal desktop account. The installer calls sudo for OS packages."
  exit 1
fi
if [[ "$(dpkg --print-architecture)" != arm64 ]]; then
  echo "This installer targets 64-bit Raspberry Pi OS (arm64)."
  exit 1
fi
sudo apt-get update
sudo apt-get install -y python3-venv python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1 fswebcam rpicam-apps python3-gpiozero python3-cryptography
/usr/bin/python3 -m venv --system-site-packages .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install --only-binary=:all: -r requirements.txt
.venv/bin/python -c 'import cv2, numpy, onnxruntime, main'
apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$apps"
.venv/bin/python - "$apps" <<'PY'
from pathlib import Path
import sys
def quoted(text):
    escaped = str(text).replace('\\','\\\\').replace('"','\\"').replace('$','\\$').replace('`','\\`').replace('%','%%')
    return '"' + escaped.replace('\\','\\\\') + '"'
root = Path.cwd()
entry = ("[Desktop Entry]\nType=Application\nName=SAT Math Tutor\nCategories=Education;Math;\n"
         f"Exec={quoted(root/'.venv/bin/python')} {quoted(root/'main.py')}\n"
         f"Icon={root/'ui/mark.svg'}\nTerminal=false\n")
(Path(sys.argv[1])/'sat-math-tutor.desktop').write_text(entry)
PY
echo "Installed. Open SAT Math Tutor from the Education menu, or run bash run.sh."
