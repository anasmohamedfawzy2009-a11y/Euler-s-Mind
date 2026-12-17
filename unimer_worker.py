"""Persistent UniMERNet CPU worker. Runs only in the existing SAT_OCR venv."""
import base64
from contextlib import redirect_stdout
from io import BytesIO
import json
import os
from pathlib import Path
import resource
import sys
import time
import traceback

# Keep Python library diagnostics away from the JSON protocol.
protocol = sys.stdout
sys.stdout = sys.stderr

def send(payload):
    protocol.write(json.dumps(payload, ensure_ascii=True) + '\n')
    protocol.flush()

try:
    root = Path(sys.argv[1]).resolve()
    config = Path(sys.argv[2]).resolve()
    repo = root / 'UniMERNet'
    sys.path.insert(0, str(repo))
    os.chdir(repo)
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    os.environ['NO_ALBUMENTATIONS_UPDATE'] = '1'
    import torch
    from torch.ao.quantization import quantize_dynamic
    from omegaconf import OmegaConf
    from PIL import Image, ImageOps
    from unimernet.models.unimernet.unimernet import UniMERModel
    from unimernet.processors import load_processor

    cfg = OmegaConf.load(config)
    cfg.model.model_config.model_name = str(root / 'models/unimernet_small')
    cfg.model.tokenizer_config.path = str(root / 'models/unimernet_small')
    cfg.model.load_pretrained = False
    cfg.model.load_finetuned = False
    cfg.run.device = 'cpu'
    cfg.run.distributed = False
    cfg.run.batch_size_eval = 1
    cfg.run.num_workers = 0
    torch.set_num_threads(4)
    started = time.perf_counter()
    model = UniMERModel.from_config(cfg.model)
    checkpoint = torch.load(root / 'best_model_verified.pth', map_location='cpu', weights_only=True, mmap=True)
    state = checkpoint.get('model', checkpoint.get('state_dict', checkpoint))
    model.load_state_dict(state, strict=True)
    del state, checkpoint
    model.eval()
    model.max_seq_len = 64
    torch.set_num_threads(1)
    if 'qnnpack' not in torch.backends.quantized.supported_engines:
        raise RuntimeError('QNNPACK unavailable; INT8 mode cannot start')
    torch.backends.quantized.engine = 'qnnpack'
    encoder = {name for name, m in model.named_modules() if type(m) is torch.nn.Linear and 'encoder' in name.split('.')}
    decoder = {name for name, m in model.named_modules() if type(m) is torch.nn.Linear and 'decoder' in name.split('.') and name.split('.')[-1] in {'q_proj','k_proj','v_proj','out_proj','fc1','fc2'}}
    if not encoder or not decoder:
        raise RuntimeError('Expected encoder and decoder layers not found')
    selected = encoder | decoder
    model = quantize_dynamic(model, qconfig_spec=selected, dtype=torch.qint8, inplace=True).eval()
    converted = sum(isinstance(model.get_submodule(n), torch.ao.nn.quantized.dynamic.Linear) for n in selected)
    if converted != len(selected) or converted != 227:
        raise RuntimeError(f'Expected 227 converted layers; found {converted}')
    processor = load_processor('formula_image_eval', cfg.datasets.formula_rec_eval.vis_processor.eval)
    send({'ready': True, 'layers': converted, 'startup_seconds': round(time.perf_counter()-started,3)})
except Exception as exc:
    traceback.print_exc()
    send({'ready': False, 'error': str(exc)})
    sys.exit(1)

for line in sys.stdin:
    try:
        request = json.loads(line)
        if request.get('exit'):
            break
        start = time.perf_counter()
        with Image.open(BytesIO(base64.b64decode(request['photo'], validate=True))) as source:
            image = ImageOps.exif_transpose(source).convert('RGB')
        # Rotate only if explicitly requested; portrait fractions may be valid.
        rotation = request.get('rotation', 0)
        if rotation not in (0, 90, 180, 270):
            raise ValueError('Invalid image rotation')
        if rotation:
            image = image.rotate(rotation, expand=True)
        tensor = processor(image).unsqueeze(0)
        with torch.inference_mode():
            output = model.generate({'image': tensor}, do_sample=False, temperature=1.0, top_p=1.0)
        value = output['pred_str'][0]
        send({'ok': True, 'latex': value, 'ocr_seconds': round(time.perf_counter()-start,3), 'peak_mib': round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024,2)})
    except Exception as exc:
        traceback.print_exc()
        send({'ok': False, 'error': str(exc)})
