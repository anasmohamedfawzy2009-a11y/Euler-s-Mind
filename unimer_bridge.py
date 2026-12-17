"""Connect the desktop's system Python to the warm Python 3.10 OCR worker."""
import atexit
import base64
import json
import os
from pathlib import Path
import queue
import subprocess
import threading

class UniMERBridge:
    def __init__(self, config, rotation=0, root=None, command=None, startup_timeout=240, read_timeout=120):
        self.root = Path(root or Path.home() / 'SAT_OCR').expanduser().resolve()
        self.config = Path(config).expanduser().resolve()
        self.rotation = int(rotation)
        if self.rotation not in (0, 90, 180, 270):
            raise ValueError('OCR rotation must be 0, 90, 180 or 270')
        self.command = command or [str(self.root / '.venv/bin/python'), '-u', str(Path(__file__).with_name('unimer_worker.py')), str(self.root), str(self.config)]
        self.startup_timeout = startup_timeout
        self.read_timeout = read_timeout
        self.proc = None
        self.messages = None
        self.lock = threading.RLock()
        self.log_path = self.root / 'unimer_app_worker.log'
        self._closed = False
        atexit.register(self.close)

    @staticmethod
    def _pump(pipe, messages):
        try:
            for line in pipe:
                try:
                    payload = json.loads(line)
                    if isinstance(payload, dict):
                        messages.put(payload)
                except (ValueError, UnicodeError):
                    pass
        finally:
            messages.put(None)

    def _receive(self, timeout):
        try:
            result = self.messages.get(timeout=timeout)
        except queue.Empty:
            self._stop()
            raise RuntimeError('UniMERNet timed out. Retry with one short, clear final answer. See ' + str(self.log_path))
        if result is None:
            self._stop()
            raise RuntimeError('UniMERNet stopped. See ' + str(self.log_path))
        return result

    def _stop(self):
        p, self.proc = self.proc, None
        if p is None:
            return
        if p.poll() is None:
            p.terminate()
            try:
                p.wait(timeout=3)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
        for pipe in (p.stdin, p.stdout):
            if pipe:
                pipe.close()

    def start(self):
        with self.lock:
            if self._closed:
                raise RuntimeError('OCR service closed')
            if self.proc is not None and self.proc.poll() is None:
                return
            self._stop()
            self.root.mkdir(parents=True, exist_ok=True)
            with self.log_path.open('a') as log:
                self.proc = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True, bufsize=1, env={**os.environ, 'HF_HUB_OFFLINE':'1', 'TRANSFORMERS_OFFLINE':'1', 'NO_ALBUMENTATIONS_UPDATE':'1'})
            self.messages = queue.Queue()
            threading.Thread(target=self._pump, args=(self.proc.stdout,self.messages), daemon=True).start()
            result = self._receive(self.startup_timeout)
            if not result.get('ready'):
                self._stop()
                raise RuntimeError('UniMERNet startup failed: ' + str(result.get('error','unknown error')) + '. See ' + str(self.log_path))
            with self.log_path.open('a') as log:
                log.write('OCR SYSTEM READY: ' + json.dumps(result) + '\n')

    def read(self, photo):
        with self.lock:
            self.start()
            try:
                self.proc.stdin.write(json.dumps({'photo':base64.b64encode(photo).decode('ascii'), 'rotation':self.rotation}) + '\n')
                self.proc.stdin.flush()
            except (OSError, ValueError):
                self._stop()
                raise RuntimeError('UniMERNet worker disconnected; retry the photo.')
            result = self._receive(self.read_timeout)
            if not result.get('ok'):
                raise RuntimeError('UniMERNet could not read the photo: ' + str(result.get('error','unknown error')))
            from poster_components import final_answer
            return {'engine':'UniMERNet Small', 'backend':'PyTorch INT8', 'latex':result['latex'], 'answer':final_answer(result['latex']), 'ocr_seconds':result['ocr_seconds'], 'peak_mib':result['peak_mib']}

    def close(self):
        with self.lock:
            self._closed = True
            self._stop()
