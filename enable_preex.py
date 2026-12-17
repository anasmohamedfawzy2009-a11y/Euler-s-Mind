"""Enable the tested Pi INT8 configuration without changing cloud or sensor settings."""
import argparse, json, os, shutil, time
from pathlib import Path

p=argparse.ArgumentParser()
p.add_argument('--app', type=Path, default=Path.home()/'sat-tutor-pi')
p.add_argument('--rotation', type=int, choices=[0,90,180,270], default=0)
p.add_argument('--disable', action='store_true')
a=p.parse_args()
root=Path.home()/'SAT_OCR'
config=Path(os.environ.get('XDG_CONFIG_HOME', Path.home()/'.config'))/'sat-math-tutor/evaluation.json'
config.parent.mkdir(parents=True, exist_ok=True)
if a.disable:
    options=json.loads(config.read_text()) if config.exists() else {}
    options.pop('unimer_backend',None); options.pop('unimer_rotation',None); options['unimer_config']=None
else:
    needed=[root/'.venv/bin/python', root/'best_model_verified.pth', root/'cfg_pi.yaml', root/'UniMERNet/unimernet/__init__.py']
    for f in needed:
        if not f.is_file(): raise SystemExit('Missing: '+str(f))
    options=json.loads(config.read_text()) if config.exists() else {}
    options.update(unimer_backend='pi-int8',unimer_rotation=a.rotation,unimer_config=str(root/'cfg_pi.yaml'))
if config.exists(): shutil.copy2(config, config.with_name('evaluation.before-'+str(time.time_ns())+'.json'))
tmp=config.with_suffix('.tmp'); tmp.write_text(json.dumps(options,indent=2)+'\n'); os.replace(tmp,config)
print('PaddleOCR fallback enabled.' if a.disable else 'Pi UniMERNet INT8 enabled. Restart the app.')
print('Config:', config)
