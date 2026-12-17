"""Capture a single still, releasing the camera when the command exits."""
from pathlib import Path
from shutil import which
import subprocess
from tempfile import TemporaryDirectory


def capture():
    with TemporaryDirectory(prefix="sat-paper-") as directory:
        output = Path(directory) / "paper.jpg"
        pi = which("rpicam-still") or which("libcamera-still")
        commands = []
        if pi:
            commands.append([pi, "-n", "-t", "1200", "--width", "1280", "--height",
                             "960", "--encoding", "jpg", "-o", str(output)])
        webcam = which("fswebcam")
        if webcam:
            for device in sorted(Path("/dev").glob("video[0-9]*")):
                # A Pi also exposes codec and metadata nodes. Only try USB video nodes.
                node = Path("/sys/class/video4linux") / device.name / "device"
                if "usb" in str(node.resolve()).lower():
                    commands.append([webcam, "-q", "-d", str(device), "-r", "1280x960",
                                     "-S", "3", "--no-banner", str(output)])
        for command in commands:
            output.unlink(missing_ok=True)
            try:
                result = subprocess.run(command, capture_output=True, timeout=9, check=False)
            except (OSError, subprocess.TimeoutExpired):
                continue
            if result.returncode == 0 and output.exists():
                data = output.read_bytes()
                if data.startswith(b"\xff\xd8"):
                    return data
        raise RuntimeError("No camera took a photo. Check the camera connection and video-group access, close other camera apps, or choose an image file.")
