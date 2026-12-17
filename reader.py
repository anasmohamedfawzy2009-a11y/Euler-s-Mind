"""Offline PP-OCR inference for a single page. Models stay warm between scans."""
import json
import math
import os
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

MODELS = Path(__file__).resolve().parent / "models"


class Reader:
    def __init__(self):
        ort.disable_telemetry_events()
        options = ort.SessionOptions()
        options.log_severity_level = 3
        options.intra_op_num_threads = min(2, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        options.enable_mem_pattern = False
        cv2.setNumThreads(1)
        def model(name):
            return ort.InferenceSession(str(MODELS / name), sess_options=options,
                                        providers=["CPUExecutionProvider"])
        self.detector = model("det.onnx")
        self.recognizer = model("rec.onnx")
        self.alphabet = json.loads((MODELS / "alphabet.json").read_text())

    @staticmethod
    def infer(model, pixels):
        tensor = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None], dtype=np.float32)
        return model.run(None, {model.get_inputs()[0].name: tensor})[0]

    def rows(self, image):
        ih, iw = image.shape[:2]
        scale = min(960 / max(ih, iw), 1.6)
        w, h = [max(32, round(n * scale / 32) * 32) for n in (iw, ih)]
        pixels = cv2.resize(image, (w, h)).astype(np.float32) / 255
        prob = self.infer(self.detector, (pixels - (.485, .456, .406)) / (.229, .224, .225))[0, 0]
        count, labels, stats, _ = cv2.connectedComponentsWithStats((prob >= .3).astype('uint8'), connectivity=4)
        sums = np.bincount(labels.ravel(), weights=prob.ravel(), minlength=count)
        boxes = []
        for label in range(1, count):
            x, y, bw, bh, area = stats[label]
            if area < 8 or min(bw, bh) < 3 or sums[label] / area < .58:
                continue
            margin = 1.5 * area / (2 * (bw + bh))
            boxes.append(((x-margin)*iw/w, (y-margin)*ih/h,
                          (x+bw+margin)*iw/w, (y+bh+margin)*ih/h))
        rows = []
        for x, y, right, bottom in sorted(boxes, key=lambda box: box[1]+box[3]):
            for i, (l, t, r, b) in enumerate(rows):
                if abs(t+b-y-bottom)/2 < .55 * max(b-t, bottom-y):
                    rows[i] = (min(l,x), min(t,y), max(r,right), max(b,bottom))
                    break
            else:
                rows.append((x,y,right,bottom))
        return sorted(rows, key=lambda box: box[1]+box[3])

    def line(self, image, box, padding):
        x, y, right, bottom = box
        m = padding * (bottom-y)
        ih, iw = image.shape[:2]
        crop = image[max(0,math.floor(y-m)):min(ih,math.ceil(bottom+m)),
                     max(0,math.floor(x-m)):min(iw,math.ceil(right+m))]
        width = min(1600, max(1, math.ceil(48*crop.shape[1]/crop.shape[0])))
        pixels = np.zeros((48, max(320, math.ceil(width/8)*8), 3), dtype=np.float32)
        pixels[:, :width] = cv2.resize(crop, (width,48)).astype(np.float32) / 127.5 - 1
        scores = self.infer(self.recognizer, pixels)[0]
        if scores.shape[-1] != len(self.alphabet):
            raise RuntimeError("Recognition alphabet mismatch")
        letters, previous = [], 0
        for step, idx in enumerate(scores.argmax(axis=1)):
            confidence = float(scores[step, idx])
            if idx and idx != previous:
                letters.append(dict(character=self.alphabet[idx], confidence=confidence))
            elif idx:
                letters[-1]["confidence"] = max(letters[-1]["confidence"], confidence)
            previous = idx
        return letters

    def read(self, image_bytes):
        image = cv2.imdecode(np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Choose a readable JPEG or PNG.")
        rows = self.rows(image)
        if not rows:
            return None
        x, y, right, bottom = rows[-1]
        if len(rows) > 1:
            l, t, r, b = rows[-2]
            if y-b < .9*(bottom-y) and r-l < 2.2*(b-t) and abs(l+r-x-right)/2 < bottom-y:
                return None  # A stacked fraction can look like two separate final answers.
        return [self.line(image, rows[-1], padding) for padding in (.03,.16)]
