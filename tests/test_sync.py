"""Run from the app folder: python -m unittest discover -s tests -v."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from uuid import uuid4

from submissions import Journal, transmit
from poster_components import final_answer


class Receiver(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        item = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        key = (item["device"],item["id"])
        payload = item["record"]
        mode = self.server.mode
        if mode == "offline":
            self.send_error(503)
            return
        if self.server.records.setdefault(key,payload) != payload:
            self.send_error(409)
            return
        if mode == "lost-receipt":
            self.close_connection = True
            return
        ack = {"device":key[0], "id":"unrelated" if mode=="wrong-id" else key[1]}
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(ack).encode())


class Trials(unittest.TestCase):
    def test_offline_restart_and_acknowledgement(self):
        with TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1",0),Receiver) as http:
            thread=Thread(target=http.serve_forever,daemon=True)
            http.records={}
            thread.start()
            try:
                origin="http://127.0.0.1:"+str(http.server_port)
                def send(item):
                    return transmit(item,"local-test",origin)
                for count in (10,20,30):
                    folder=Path(tmp)/str(count)
                    journal=Journal(folder)
                    rows=[{"id":str(uuid4()),"record":{"source":"direct","correct":True,"answer":"7","at":i}} for i in range(count)]
                    journal.save(rows)
                    http.mode="offline"
                    with self.assertRaises(HTTPError):
                        journal.flush(send)
                    journal=Journal(folder)
                    for mode,error in [("lost-receipt",OSError),("wrong-id",ValueError)]:
                        http.mode=mode
                        with self.assertRaises(error):
                            journal.flush(send)
                        self.assertEqual(journal.status()["pending"],count)
                    http.mode="online"
                    journal.flush(send)
                    journal.save(rows)
                    journal.flush(send)
                    self.assertEqual(journal.status()["synced"],count)
                    self.assertEqual(sum(d==journal.device for d,_ in http.records),count)
                    with self.assertRaises(ValueError):
                        journal.save([{"id":rows[0]["id"],"record":{"source":"direct","at":0,"answer":"8"}}])
                self.assertEqual(len(http.records),60)
            finally:
                http.shutdown()

    def test_formula_output(self):
        self.assertEqual(final_answer(r"x=\frac{-3}{2}"),"-3/2")
        self.assertEqual(final_answer(r"\boxed{B}"),"B")
        self.assertIsNone(final_answer("w+7=357"))

if __name__=="__main__":
    unittest.main()
