import {desktopRequest} from "./desktop.mjs";

export const cameraPanel = `<section class="panel"><h2>Photograph your paper</h2>
<p id="cameraHelp">Write one final number, fraction (for example −3/2), or answer letter A–D. Keep it upright, well lit, and fully inside the photo. Whole solutions, graphs, and working equations are not supported as final answers.</p>
<p>When you press Take photo, a three-second countdown gives you time to hold your paper steady. You will confirm the recognized answer before it is graded.</p>
<div class="actions"><button id="snap" class="primary" aria-describedby="cameraHelp">Take photo</button>
<button id="cancelCapture" hidden>Cancel countdown</button><button id="distance">Measure paper distance</button>
<label class="btn photo-file">Choose photo<input id="photoFile" type="file" accept="image/*"></label></div>
<p id="cameraMessage" role="status" aria-live="polite" aria-atomic="true" class="muted"></p></section>`;

async function prepare(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();image.src = url;await image.decode();
    const ratio = Math.min(1, 1280 / Math.max(image.width, image.height));
    const frame = document.createElement("canvas");
    frame.width = Math.max(1, Math.round(image.width * ratio));frame.height = Math.max(1, Math.round(image.height * ratio));
    frame.getContext("2d").drawImage(image, 0, 0, frame.width, frame.height);
    return frame.toDataURL("image/jpeg", .9);
  } finally { URL.revokeObjectURL(url); }
}
function wait(ms, signal) {
  return new Promise((resolve,reject) => {
    if(signal.aborted) return reject(new DOMException("Cancelled", "AbortError"));
    const stop = () => { clearTimeout(timer);reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort",stop);resolve(); }, ms);
    signal.addEventListener("abort",stop,{once:true});
  });
}
export function connectCamera(onPhoto) {
  const controller = new AbortController();let capture = null, busy = false;
  const snap = document.getElementById("snap"), file = document.getElementById("photoFile");
  const message = document.getElementById("cameraMessage"), cancel = document.getElementById("cancelCapture"), distance = document.getElementById("distance");
  const disable = value => { snap.disabled = file.disabled = distance.disabled = value; };
  async function take(source, countdown) {
    if(busy || controller.signal.aborted) return;
    busy = true;disable(true);capture = new AbortController();const request = capture;
    try {
      if(countdown) {
        cancel.hidden = false;
        for(let seconds=3;seconds>0;seconds--) {
          message.textContent = `Taking photo in ${seconds}… Hold your paper steady.`;
          await wait(1000,request.signal);
        }
        cancel.hidden = true;
        message.textContent = "Taking your photo now. Keep still…";
        // Give the status text a chance to render before capture starts.
        await wait(100,request.signal);
      } else message.textContent = "Opening your selected photo…";
      const blob = await source(request.signal);
      if(request.signal.aborted) return;
      message.textContent = "Photo received. Preparing it for the handwriting reader…";
      const photo = await prepare(blob);
      if(!request.signal.aborted && !controller.signal.aborted) onPhoto(photo);
    } catch(error) {
      if(!controller.signal.aborted) message.textContent = request.signal.aborted ? "Countdown cancelled. No photo was taken. Press Take photo when ready." : "Could not open the photo. Check the camera or choose an image, then try again. " + error.message;
    } finally {
      capture = null;busy = false;
      if(!controller.signal.aborted) { disable(false);cancel.hidden = true;file.value = ""; }
    }
  }
  cancel.onclick = () => capture?.abort();
  distance.onclick = async () => {
    if(busy) return;
    disable(true);
    try { const status=await (await desktopRequest("distance",null,controller.signal)).json();if(!controller.signal.aborted)message.textContent=status.message; }
    catch(error){if(!controller.signal.aborted)message.textContent=error.message;}
    finally { if(!controller.signal.aborted) disable(false); }
  };
  snap.onclick = () => take(async signal => (await desktopRequest("capture",null,signal)).blob(),true);
  file.onchange = () => { const selected=file.files[0];if(selected)take(()=>selected,false); };
  return () => {controller.abort();capture?.abort();};
}
