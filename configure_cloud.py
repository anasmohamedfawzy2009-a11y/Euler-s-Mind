"""Pair a Pi through its owner's signed-in dashboard. No plaintext key transfer."""
import base64
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import Request, build_opener
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding,rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from submissions import CONFIG, ORIGIN, NoRedirect


def main():
    if not ORIGIN:
        raise SystemExit("Set EULER_CLOUD_ORIGIN to your own authorized cloud endpoint before pairing.")
    downloads = Path.home() / "Downloads"
    downloads.mkdir(exist_ok=True)
    CONFIG.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    private_path = CONFIG.with_name("pairing-private.pem")
    request_path = downloads / "euler-pi-request.pem"
    reply_path = downloads / "euler-pair.json"
    if not reply_path.is_file():
        if not private_path.exists():
            key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
            mode=os.O_WRONLY|os.O_CREAT|os.O_EXCL
            with os.fdopen(os.open(private_path,mode,0o600),"wb") as f:
                f.write(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
        else:
            key=serialization.load_pem_private_key(private_path.read_bytes(),password=None)
        request_path.write_bytes(key.public_key().public_bytes(serialization.Encoding.PEM,serialization.PublicFormat.SubjectPublicKeyInfo))
        print("Open this private dashboard with the project owner's account:",ORIGIN)
        print("Under Connect your Raspberry Pi select",request_path)
        print("Save euler-pair.json in this Pi's Downloads folder, then run this command again.")
        return
    if not private_path.is_file():
        raise SystemExit("This reply needs the Pi that created the request. Move the reply out of Downloads to start new pairing.")
    try:
        key=serialization.load_pem_private_key(private_path.read_bytes(),password=None)
        reply=json.loads(reply_path.read_text())
        aes=key.decrypt(base64.b64decode(reply["key"]),padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
        token=AESGCM(aes).decrypt(base64.b64decode(reply["iv"]),base64.b64decode(reply["sealed"]),None).decode()
    except Exception:
        raise SystemExit("Could not unlock this reply. Use the pairing request generated on this Pi.")
    req=Request(ORIGIN+"/health",headers={"OAI-Sites-Authorization":"Bearer "+token})
    try:
        with build_opener(NoRedirect()).open(req,timeout=12) as response:
            if json.load(response).get("status")!="ready":
                raise ValueError
    except (ValueError,OSError):
        raise SystemExit("Cloud verification failed. Reconnect and run pairing again.")
    with NamedTemporaryFile(dir=CONFIG.parent,mode="w",delete=False) as tmp:
        json.dump({"token":token},tmp)
    os.replace(tmp.name,CONFIG)
    private_path.unlink()
    reply_path.unlink()
    print("Connected. Open Settings in the tutor to check pending and acknowledged records.")

if __name__=="__main__":
    main()
