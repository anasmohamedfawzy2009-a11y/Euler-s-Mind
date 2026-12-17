"""Integration contract tests using a fake worker, not the real neural model."""
import json, sys, tempfile, unittest
from pathlib import Path
from unimer_bridge import UniMERBridge
from poster_components import final_answer

FAKE = '''import json,sys,base64
print(json.dumps({'ready':True,'layers':227}),flush=True)
for line in sys.stdin:
    request=json.loads(line)
    assert base64.b64decode(request['photo'])==b'photo'
    assert request['rotation']==90
    print(json.dumps({'ok':True,'latex':r'\\frac { - 3 } { 2 }','ocr_seconds':10.0,'peak_mib':2300}),flush=True)
'''
class BridgeTest(unittest.TestCase):
    def test_warm_worker_reused(self):
        with tempfile.TemporaryDirectory() as d:
            bridge=UniMERBridge(Path(d)/'config.yaml',rotation=90,root=d,command=[sys.executable,'-u','-c',FAKE],startup_timeout=5,read_timeout=5)
            try:
                bridge.start()
                pid=bridge.proc.pid
                for _ in range(3):
                    result=bridge.read(b'photo')
                    self.assertEqual(result['answer'],'-3/2')
                    self.assertEqual(result['backend'],'PyTorch INT8')
                    self.assertEqual(bridge.proc.pid,pid)
            finally: bridge.close()
            self.assertIsNone(bridge.proc)
    def test_token_spacing(self):
        self.assertEqual(final_answer('x = 1 2'),'12')
        self.assertEqual(final_answer(r'\frac { 3 } { 2 }'),'3/2')
        self.assertIsNone(final_answer('3 x ^ 2 + 3 x = 0'))
    def test_bad_start(self):
        with tempfile.TemporaryDirectory() as d:
            bridge=UniMERBridge(Path(d)/'cfg.yaml',root=d,command=[sys.executable,'-u','-c','print(\'{"ready":false,"error":"test failure"}\')'],startup_timeout=5)
            try:
                with self.assertRaisesRegex(RuntimeError,'test failure'): bridge.start()
            finally: bridge.close()
