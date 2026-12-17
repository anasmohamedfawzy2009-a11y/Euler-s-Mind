import {value} from "./math.mjs";
const numberPattern=/^[+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:\s*\/\s*[+-]?\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/;
const normalize=s=>s.normalize("NFKC").replace(/[−–]/g,"-").replace(/[⁄∕]/g,"/").trim();
function candidate(letters){
  if(!letters?.length)return null;
  const text=normalize(letters.map(l=>l.character).join(""));
  // Only standalone answers and explicit final assignments count. A working equation
  // such as "w + 7 = 357" does not, by itself, give the final value of w.
  let final=text;
  // A single variable assignment can follow a comma or a completed equation.
  // Reject "2 + w = 350", where the right-hand side is an intermediate value.
  for(const match of text.matchAll(/(?:[a-z]|(?:final\s+)?answer)\s*[:=]\s*/ig)){
    const before=text.slice(0,match.index);
    if(!before || /[,;]\s*$/.test(before) || (before.includes("=") && /\d\s+$/.test(before))){
      final=text.slice(match.index+match[0].length).trim();
    }
  }
  const selection=final.match(/^(?:choice\s+|option\s+)?\(?([A-D])\)?[.]?$/i);
  if(!selection && !numberPattern.test(final))return null;
  const answer=selection?selection[1].toUpperCase():final.replace(/[,\s]/g,"");
  if(!selection){try{value(answer);}catch{return null;}}
  const scores=letters.filter(l=>l.character.trim()).slice(-Math.max(answer.length,1)).map(l=>l.confidence);
  if(!scores.length || Math.min(...scores)<.64 || scores.reduce((a,b)=>a+b,0)/scores.length<.88)return null;
  return {answer,text};
}
export function readFinalAnswer(readings){
  if(!readings)return null;
  const [a,b]=readings.map(candidate);
  return a && b && a.answer===b.answer?a:null;
}
function numericChoice(html){
  const template=document.createElement("template");template.innerHTML=html;
  function mathText(node){
    if(node.nodeType===3)return node.textContent;
    if(node.localName==="annotation")return "";
    const parts=[...node.childNodes].map(mathText);
    if(node.localName==="mfrac"||node.localName==="msup"){
      const args=[...node.children].map(mathText);
      if(args.length!==2)return "?";
      return "(("+args[0]+")"+(node.localName==="mfrac"?"/":"^")+"("+args[1]+"))";
    }
    if(["img","svg","msub","msqrt","mroot","mtable"].includes(node.localName))return "?";
    return parts.join("");
  }
  return value(normalize(mathText(template.content)).replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,""));
}
export function photoChoice(item,answer){
  if(/^[A-D]$/.test(answer))return answer;
  let choices;
  try{choices=item.answerOptions.map(o=>numericChoice(o.content));}catch{return null;}
  if(new Set(choices).size!==choices.length)return null;
  const i=choices.indexOf(value(answer));
  // With entirely numeric options, an unlisted number is a definite incorrect response.
  return i<0?"unlisted":String.fromCharCode(65+i);
}
