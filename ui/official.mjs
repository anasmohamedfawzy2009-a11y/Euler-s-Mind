import {desktopRequest} from "./desktop.mjs";
import DOMPurify from "./vendor/purify.es.mjs";
import {value} from "./math.mjs";

export async function loadOfficialQuestion(record,signal) {
  const response = await desktopRequest("question",record.externalId,signal);
  const q = await response.json();
  if (q.externalid!==record.externalId || !q.stem || !q.rationale || !q.correct_answer?.length || q.type!==record.type) throw new Error("The question is unavailable.");
  return q;
}
export function officialMarkup(html) {
  if (!html) return "";
  const inert = document.createElement("template");
  inert.innerHTML = html;
  // Keep publisher figure styling inside standalone, non-interactive images.
  for (const svg of inert.content.querySelectorAll("svg")) {
    const img = document.createElement("img");
    img.alt = svg.querySelector("title,desc")?.textContent || svg.getAttribute("aria-label") || "Diagram accompanying this question";
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    svg.replaceWith(img);
  }
  for (const fenced of Array.from(inert.content.querySelectorAll("mfenced")).reverse()) {
    const tag = name => document.createElementNS("http://www.w3.org/1998/Math/MathML",name);
    const op = text => {const n=tag("mo"); n.textContent=text; return n;};
    const row = tag("mrow");
    const children = [...fenced.children];
    const separators=(fenced.getAttribute("separators")??",").replace(/\s/g,"");
    row.append(op(fenced.getAttribute("open")??"("));
    children.forEach((child,i)=>{
      if(i && separators)row.append(op(separators[Math.min(i-1,separators.length-1)]));
      row.append(child);
    });
    row.append(op(fenced.getAttribute("close")??")")); fenced.replaceWith(row);
  }
  return DOMPurify.sanitize(inert.innerHTML,{
    USE_PROFILES:{html:true,mathMl:true},FORBID_TAGS:["style","form","input","button","select","textarea","audio","video","iframe","a"],
    FORBID_ATTR:["style","id","name","class","srcset"],ADD_ATTR:["alttext","mathvariant","notation","columnspan","rowspan"]
  });
}
export function checkOfficial(q,answer) {
  if (q.type==="mcq") {
    const letter=answer.trim().toUpperCase();
    if(!/^[A-D]$/.test(letter))throw Error("Enter the letter of your answer choice, A through D.");
    return q.correct_answer.includes(letter);
  }
  const candidate=value(answer);
  return q.correct_answer.some(reference=>value(reference)===candidate);
}
