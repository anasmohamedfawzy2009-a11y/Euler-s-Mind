import {desktopRequest} from "./desktop.mjs";
import {attemptPrefix} from "./rewards.mjs";

export async function saveRows(rows) {
  await desktopRequest("save-attempts", JSON.stringify(rows));
}

export async function restoreHistory() {
  const history = await (await desktopRequest("history")).json();
  const known = new Set(history.map(row => row.id));
  const legacy = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(attemptPrefix)) continue;
    const id = key.slice(attemptPrefix.length);
    if (!known.has(id)) legacy.push({id, record:JSON.parse(localStorage.getItem(key))});
  }
  for (let i=0; i<legacy.length; i+=80) await saveRows(legacy.slice(i,i+80));
  for (const {id,record} of history) {
    if (record.source === "mock-result") continue;
    localStorage.setItem(attemptPrefix+id, JSON.stringify(record));
    if (record.source === "math-mock" && record.correct)
      localStorage.setItem("sat-tutor:test-point:math-"+record.test+"."+(record.module-1)+"."+(record.position-1),"1");
  }
}
