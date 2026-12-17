import {desktopRequest} from "./desktop.mjs";
import {attemptPrefix} from "./rewards.mjs";

const ocrPrefix = "sat-tutor:ocr-verified:v1:";
const finite = value => Number.isFinite(value) && value >= 0;
const bytes = value => !finite(value) ? "Unavailable" : value < 1024 ? value + " B" : value < 1024**2 ? (value/1024).toFixed(1) + " KiB" : (value/1024**2).toFixed(1) + " MiB";
async function snapshot() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try { return await (await desktopRequest("sync-status", null, controller.signal)).json(); }
  catch { return null; }
  finally { clearTimeout(timer); }
}
export async function beginMeasurement() {
  const measurement = {elapsed:0, started:performance.now(), before:null, responseMs:null};
  measurement.before = await snapshot();
  return measurement;
}
export function pauseMeasurement(m) {
  if(m && m.started !== null) { m.elapsed += performance.now() - m.started; m.started = null; }
}
export function resumeMeasurement(m) {
  if(m && m.started === null && m.responseMs === null) m.started = performance.now();
}
export function verifyOCR(id, matched) {
  try {
    const key = ocrPrefix + id;
    if(localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({matched:!!matched, at:Date.now()}));
    return true;
  } catch { return false; }
}
function accuracy(prefix, predicate) {
  try {
    const rows = Object.keys(localStorage).filter(key => key.startsWith(prefix)).flatMap(key => {
      try { return [JSON.parse(localStorage.getItem(key))]; } catch { return []; }
    }).filter(row => row && predicate(row) !== null);
    const right = rows.filter(predicate).length;
    return rows.length ? `${right}/${rows.length} (${Math.round(right/rows.length*100)}%)` : "No verified trials yet";
  } catch { return "Unavailable"; }
}
export const performancePanel = `<section class="panel performance-panel" aria-labelledby="performanceHeading">
<h2 id="performanceHeading">Performance for this answer</h2>
<dl class="performance-grid">
<div><dt>Response time</dt><dd data-metric="response">Measuring…</dd></div>
<div><dt>RAM usage</dt><dd data-metric="ram">Measuring…</dd></div>
<div><dt>Student accuracy</dt><dd data-metric="accuracy">Measuring…</dd></div>
<div><dt>Data transfer</dt><dd data-metric="transfer">Measuring…</dd></div>
</dl><p data-metric="ocr"></p><details><summary>How measurements work</summary><p data-metric="queue" class="muted"></p>
<p class="fine">Response time runs from starting the read/check until feedback is rendered, excluding your handwriting-confirmation pause and the camera countdown. RAM is a whole-device snapshot, not peak app memory. Traffic is the change in non-loopback device counters while checking and confirming this answer; it includes other apps and background sync, and excludes later transfers. Student accuracy covers saved practice attempts. OCR accuracy covers only readings you verified on this device.</p></details></section>`;
export function showPerformance(m) {
  const panel = document.querySelector(".performance-panel");
  if(!panel) return;
  const set = (key, text) => { if(panel.isConnected) panel.querySelector(`[data-metric="${key}"]`).textContent = text; };
  set("accuracy", accuracy(attemptPrefix, row => ["direct","photo-ai"].includes(row.source) && typeof row.correct === "boolean" ? row.correct : null).replace("No verified trials yet", "No practice attempts yet"));
  set("ocr", "Verified OCR accuracy: " + accuracy(ocrPrefix, row => typeof row.matched === "boolean" ? row.matched : null));
  // Two frames allow the feedback DOM to render; never include telemetry fetch time after this point.
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    if(!panel.isConnected) return;
    if(m && m.responseMs === null) { pauseMeasurement(m); m.responseMs = Math.max(0,Math.round(m.elapsed)); }
    set("response", m && finite(m.responseMs) ? (m.responseMs/1000).toFixed(2) + " s" : "Unavailable");
    if(m && !m.after) m.after = await snapshot();
    const after = m?.after, ram = after?.metrics, before = m?.before?.metrics;
    set("ram", finite(ram?.ramUsed) && finite(ram?.ramTotal) ? bytes(ram.ramUsed) + " used / " + bytes(ram.ramTotal) + " total (device)" : "Unavailable");
    const sent = ram?.sent - before?.sent, received = ram?.received - before?.received;
    set("transfer", finite(sent) && finite(received) ? bytes(sent) + " sent · " + bytes(received) + " received (device)" : "Unavailable — no comparable counter samples");
    set("queue", finite(after?.pendingBytes) ? "Cloud queue now: " + bytes(after.pendingBytes) + " pending across all answers. This is queued JSON, not bytes already transferred." : "Cloud queue status unavailable.");
  }));
}
