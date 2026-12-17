import {beginMeasurement,pauseMeasurement,resumeMeasurement,verifyOCR,performancePanel,showPerformance} from "./performance.mjs";
import {saveRows,restoreHistory} from "./journal.mjs";
import {desktopRequest} from "./desktop.mjs";
import {readPhoto} from "./photo-reader.mjs";
import {photoChoice} from "./photo-answer.mjs";
import {openMathMock,mockStatus,settleFinishedMocks} from "./math-mock.mjs";
import {displayTimer,elapsedTime,formatElapsed,timerMarkup} from "./question-time.mjs";
import {cameraPanel,connectCamera} from "./camera.mjs";
import {attemptPrefix,totalPoints,feedbackMessage} from "./rewards.mjs";
import {loadOfficialQuestion,officialMarkup,checkOfficial} from "./official.mjs";
import {grade} from "./math.mjs";
import {drawGraph} from "./graph.js";

const $ = id => document.getElementById(id);
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const topics = ["Algebra","Advanced Math","Problem Solving and Data Analysis","Geometry and Trigonometry"];
const icons = {
  book:'<path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 7v14"/>',
  bars:'<path d="M3 20h18M6 16v-4m6 4V7m6 9V3"/>',
  levels:'<path d="M4 19v-4m5 4v-7m5 7V9m5 10V5"/>',
  sliders:'<path d="M3 7h4m5 0h9M3 17h10m5 0h3"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  pencil:'<path d="m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4"/>'
};
const icon = name => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const button = (id,label,primary=false) => '<button id="'+id+'" class="'+(primary?"btn primary":"btn")+'">'+label+'</button>';
const bind = (id,fn) => $(id).addEventListener("click",fn);
const keyPrefix = attemptPrefix;
let disconnectCamera, stopQuestionTimer, closeMock, photoRequest;
let bank = [], catalog = {}, mathMocks = [], session, observer, activeRequest;
const publisherUrl="https://satsuitequestionbank.collegeboard.org/";
const sourceCredit='<p class="source">Source: <a href="'+publisherUrl+'" target="_blank" rel="noopener noreferrer">College Board SAT Suite Question Bank</a></p>';
function go(route) {
  if (location.hash === "#"+route) render();
  else location.hash = route;
}
function view(title,subtitle,html,home=false) {
  photoRequest?.abort();photoRequest=null;
  stopQuestionTimer?.();stopQuestionTimer=null;
  disconnectCamera?.();disconnectCamera=null;
  observer?.disconnect();
  $("main").innerHTML = '<div class="'+(home?"":"screen")+'"><p class="kicker">'+subtitle+'</p><h1>'+title+'</h1>'+html+'</div>';
  document.title = title+" · SAT Math Tutor";
  $("main").focus({preventScroll:true});
  window.scrollTo(0,0);
}
function timedView(title,subtitle,html) {
  view(title,subtitle,timerMarkup+html);
  stopQuestionTimer=displayTimer(document.querySelector(".question-time"),session.clock,!!session.result);
}
function home() {
  view("SAT Math Tutor","Practice workbook",'<section class="hero"><div class="hero-copy"><span class="tag">College Board question bank</span><h2>SAT Math practice</h2><p>Practice by topic, check your answer, and work through the official explanation.</p><div class="meta"><span>'+icon("book")+Object.values(catalog).flat().length+' official questions</span><span>'+icon("levels")+'Easy to hard</span></div>'+button("start",icon("pencil")+"Start Practice",true)+'</div><div class="visual" role="img" aria-label="Coordinate grid with a rising straight line through (0, 1) and (4, 4)"><canvas id="graph"></canvas><span class="graph-label">Linear functions</span></div></section><div class="tiles"><a class="tile" href="#tests"><span class="iconbox">'+icon("book")+'</span><span><strong>Full practice tests</strong><small>Take a timed, 44-question math test.</small></span></a><a class="tile" href="#progress"><span class="iconbox">'+icon("bars")+'</span><span><strong>Practice progress</strong><small>See your points, scores, and recent attempts.</small></span></a><a class="tile" href="#settings"><span class="iconbox warm">'+icon("sliders")+'</span><span><strong>Settings</strong><small>Choose text size and color theme.</small></span></a></div>',true);
  bind("start",()=>go("topics"));
  const canvas = $("graph");
  observer = new ResizeObserver(()=>drawGraph(canvas));observer.observe(canvas);
}
function choose() {
  const choices=topics.map((topic,i)=>'<section class="panel"><h2>'+escape(topic)+'</h2><div class="actions">'+[0,1].map(set=>'<button data-topic="'+i+'" data-set="'+set+'">Set '+(set+1)+' · 25 questions</button>').join("")+'</div></section>').join("");
  view("Choose a topic","Official SAT Math",'<p class="muted">Choose a math domain. Each question downloads from College Board the first time you open it. Previously opened questions are available offline on this Pi.</p><div class="domains">'+choices+'</div>'+sourceCredit+'<section class="panel"><h2>Original Algebra workbook</h2><p>Practice offline with the tutor’s 10 original questions and photo grading.</p>'+button("original","Open original workbook")+'</section>');
  document.querySelectorAll("[data-topic]").forEach(el=>el.onclick=()=>{
    const topic=topics[Number(el.dataset.topic)];
    const set=Number(el.dataset.set);
    const bookmark="sat-tutor:place:"+topic+":"+set;
    const list=catalog[topic].slice(set*25,(set+1)*25).map(q=>({...q,topic}));
    let index=0;
    try{const id=localStorage.getItem(bookmark)||localStorage.getItem("sat-tutor:place:"+topic);index=Math.max(0,list.findIndex(q=>q.id===id));}catch{}
    session={list,index,bookmark,official:true};newQuestion();
  });
  bind("original",()=>{session={list:bank,index:0,official:false};newQuestion();});
}
async function testsPage(){
  try{await settleFinishedMocks(mathMocks);}catch{view("Full math practice tests","SAT Math",'<p role="alert">Allow browser storage to start a timed test and save answers.</p>');return;}
  const cards=mathMocks.map(form=>'<article class="panel test-card"><h2>Math mock test '+form.number+'</h2><p>44 questions · Two 35-minute modules</p><a class="testlink primary" href="#math-mock-'+form.number+'">'+mockStatus(form.number)+'</a></article>').join("");
  view("Full math practice tests","SAT Math",'<p class="lead">Solve each question and enter your answer on the same screen. You have 70 minutes of working time across two modules.</p><p class="muted">These fixed-form mocks use official College Board question-bank items across all four math domains. Your score is the number of questions answered correctly.</p>'+cards);

}

function newQuestion() {
  if(session.official&&!session.reviewing)try{localStorage.setItem(session.bookmark,current().id);}catch{}
  Object.assign(session,{clock:{elapsed:0,started:null},pendingRow:null,saving:false,measurement:null,item:null,photo:null,photoReading:null,answer:"",result:null,key:crypto.randomUUID()});
  go("question");
}
const current = () => session.list[session.index];
const stepLabel = () => session.reviewing ? current().topic+" · Try Again" : current().topic+" · Question "+(session.index+1)+" of "+session.list.length;
function question() {
  if(session.official)return officialQuestion();
  const q=current();
  timedView(q.title,stepLabel(),'<div class="stagebar"><i style="width:'+((session.index+1)*100/session.list.length)+'%"></i></div><section class="panel"><p class="tag">'+q.difficulty+'</p><p class="lead">'+escape(q.statement)+'</p>'+(q.display?'<p class="math">'+escape(q.display)+'</p>':'')+'</section><p class="muted">Work through the question on paper before scanning.</p>'+button("scan","Scan My Answer",true));
  bind("scan",()=>go("scan"));
}
function questionJump() {
  return '<div class="jump"><label for="jump">Go to question</label><select id="jump">'+session.list.map((record,i)=>'<option value="'+i+'" '+(i===session.index?"selected":"")+'>'+String(i+1)+'. '+escape(record.title)+' · '+record.difficulty+'</option>').join("")+'</select></div>';
}
function bindJump(){
  if(!$("jump"))return;
  $("jump").onchange=e=>{session.index=Number(e.target.value);newQuestion();};
}
async function officialQuestion() {
  const s=session,record=current();
  const heading=escape(record.title);
  const context=stepLabel();
  const jump=s.reviewing?"":questionJump();
  if(!s.item){
    view(heading,context,jump+'<p role="status">Loading question from College Board…</p>');
    bindJump();
    const pending=new AbortController();
    activeRequest=pending;
    const timeout=setTimeout(()=>pending.abort(),18000);
    try{
      const data=await loadOfficialQuestion(record,pending.signal);
      if(activeRequest!==pending)return;
      s.item=data;
    }catch{
      if(activeRequest!==pending)return;
      view(heading,context,jump+'<section class="panel"><p role="alert">This question could not be loaded from College Board. Check your connection and try again.</p>'+button("reloadQuestion","Retry")+'</section>'+sourceCredit);
      bindJump();bind("reloadQuestion",officialQuestion);return;
    }finally{clearTimeout(timeout);if(activeRequest===pending)activeRequest=null;}
  }
  const item=s.item;
  const input=item.type==="mcq"?'<fieldset class="options"><legend>Choose your answer</legend>'+item.answerOptions.map((o,i)=>{
    const letter=String.fromCharCode(65+i);
    return '<label class="option"><input type="radio" name="choice" value="'+letter+'" '+(s.answer===letter?"checked":"")+'><strong>'+letter+'</strong><span class="publisher">'+officialMarkup(o.content)+'</span></label>';
  }).join("")+'</fieldset>':'<label for="directAnswer">Your answer</label><input id="directAnswer" type="text" maxlength="96" autocomplete="off">';
  timedView(heading,context,jump+'<section class="panel"><p class="tag">'+record.difficulty+' · Question ID '+escape(record.id)+'</p><div class="publisher">'+officialMarkup((item.stimulus||"")+item.stem)+'</div>'+input+'<p class="note" id="message" role="alert"></p><div class="actions">'+button("submitDirect","Check answer",true)+button("scan","Scan My Answer")+'</div></section>'+sourceCredit);
  bindJump();
  if(item.type==="mcq")document.querySelectorAll('[name="choice"]').forEach(r=>r.onchange=()=>s.answer=r.value);
  else{$("directAnswer").value=s.answer;$("directAnswer").oninput=e=>s.answer=e.target.value;}
  bind("scan",()=>go("scan"));
  bind("submitDirect",()=>confirmGrade("direct"));
}
function scan() {
  const s=session;
  s.photo=null;
  s.photoReading=null;
  timedView("Position your paper",stepLabel(),cameraPanel);
  disconnectCamera=connectCamera(photo=>{
    s.photo=photo;
    s.answer="";
    go("review");
  });
}
function showEnlarged(s){
  $("enlargedPhoto").src=s.photo;
  document.querySelector("dialog").showModal();
}
async function gradePhoto(s){
  s.readStarted=performance.now();
  const trial=crypto.randomUUID();
  timedView("Check your photo",stepLabel(),'<section class="panel"><img id="capturedPhoto" class="camera-image" alt="Your photographed answer"><p id="photoStatus" role="status">Preparing the handwriting reader on this device…</p><p id="message" class="note" role="alert"></p><div class="actions">'+button("again","Retake photo")+button("enlarge","Enlarge photo")+'<button id="retryPhotoRead" hidden>Read photo again</button><button id="verifyPhotoYes" class="primary" hidden>Yes, check my answer</button><button id="verifyPhotoNo" hidden>No, retake photo</button></div></section>');
  $("capturedPhoto").src=s.photo;
  const request=new AbortController();photoRequest=request;
  bind("again",()=>{request.abort();go("scan");});
  bind("enlarge",()=>showEnlarged(s));bind("retryPhotoRead",()=>gradePhoto(s));
  try{
    const measurement=await beginMeasurement();
    if(request.signal.aborted || session!==s || location.hash!=="#review")return;
    s.measurement=measurement;
    const reading=await readPhoto(s.photo,{signal:request.signal,onReading:()=>{$("photoStatus").textContent="Analyzing your handwritten final answer… Local AI may take several seconds.";}});
    if(request.signal.aborted || session!==s || location.hash!=="#review")return;
    pauseMeasurement(s.measurement);
    const mcq=s.official && s.item.type==="mcq";
    if(!reading?.answer){
      $("photoStatus").textContent=reading?.issue==="unsupported"
        ? "The reader returned text that is not a supported final answer. Write just one number, a fraction such as −3/2, or an answer letter A–D. Whole solutions, graphs, and working equations cannot be graded from a photo. No attempt was recorded."
        : "I couldn’t confidently read a supported final answer. Keep the entire answer inside the photo, move closer, improve the lighting, and retake it. No attempt was recorded.";
      return;
    }
    if(!mcq && /^[A-D]$/.test(reading.answer)){
      $("photoStatus").textContent="I read “"+reading.answer+"”, but this question needs a number or fraction, not an option letter. Retake the photo with your final numeric answer. No attempt was recorded.";
      return;
    }
    const mapped=mcq?photoChoice(s.item,reading.answer):reading.answer;
    if(mapped===null){
      $("photoStatus").textContent="I read “"+reading.answer+"”. For these choices, write the option letter A, B, C or D and retake the photo.";return;
    }
    s.photoReading=reading;s.answer=reading.answer;
    $("photoStatus").textContent="I read “"+reading.answer+"”. Does this match the final answer on your paper? Confirm the handwriting, even if you think your answer may be wrong.";
    const yes=$("verifyPhotoYes"),no=$("verifyPhotoNo");
    yes.hidden=no.hidden=false;
    yes.onclick=async()=>{
      if(yes.disabled || request.signal.aborted || session!==s)return;
      yes.disabled=no.disabled=true;
      const stored=verifyOCR(trial,true);
      if(!stored)$("message").textContent="OCR verification could not be saved on this device.";
      resumeMeasurement(s.measurement);
      await confirmGrade("photo",mapped);
      if(!s.result && yes.isConnected){pauseMeasurement(s.measurement);yes.disabled=no.disabled=false;}
    };
    no.onclick=()=>{
      if(no.disabled)return;
      verifyOCR(trial,false);request.abort();go("scan");
    };
  }catch(error){
    if(request.signal.aborted || location.hash!=="#review")return;
    $("photoStatus").textContent=error.message;
    $("retryPhotoRead").hidden=false;
  }finally{if(photoRequest===request)photoRequest=null;}
}
async function confirmGrade(method,photoAnswer){
  const s=session,q=current(),answer=s.answer.trim();
  const started=method==="photo"?s.readStarted:performance.now();
  if(s.result||s.saving)return;
  if(s.pendingRow && answer!==s.pendingRow.record.answer){
    $("message").textContent="Retry with your previously submitted answer, or reopen the question for a new attempt.";return;
  }
  let result;
  try{
    const candidate=method==="photo"?photoAnswer:answer;
    result=s.official?{correct:candidate!=="unlisted" && checkOfficial(s.item,candidate),mistake:"",note:""}:grade(q,answer);
  }catch(err){$("message").textContent=err.message;($("answer")||$("directAnswer")||document.querySelector('input[name="choice"]'))?.focus();return;}
  const key=s.key;
  s.saving=true;
  if(method==="direct"){
    const measurement=await beginMeasurement();
    if(session!==s || s.key!==key)return;
    s.measurement=measurement;
  }
  const elapsedMs=Math.floor(elapsedTime(s.clock));
  const attempt={id:q.id,topic:q.topic,answer,elapsedMs,correct:result.correct,mistake:result.mistake,at:Date.now(),source:method==="photo"?"photo-ai":"direct"};
  attempt.gradingMs=Math.round(s.measurement ? s.measurement.elapsed + (s.measurement.started === null ? 0 : performance.now()-s.measurement.started) : performance.now()-started);
  const row=s.pendingRow ||= {id:key,record:attempt};
  s.saving=true;
  try {
    await saveRows([row]);
    localStorage.setItem(keyPrefix+key,JSON.stringify(row.record));
  } catch(error) {
    if ($("message")) $("message").textContent="Could not finish saving this attempt. Retry. "+error.message;
    return;
  } finally { s.saving=false; }
  if(session!==s || s.key!==key)return;
  if(!["#review","#question"].includes(location.hash)){s.result={...result,correct:row.record.correct};return;}
  stopQuestionTimer?.();stopQuestionTimer=null;
  s.clock.elapsed=row.record.elapsedMs;
  s.answer=row.record.answer;s.result={...result,correct:row.record.correct};s.photo=null;go("feedback");
}
function feedback(){
  const s=session,q=current(),r=s.result,last=s.index===s.list.length-1;
  const expected=s.official?s.item.correct_answer.join(" or "):q.answer;
  const answerLabel=s.photoReading?"AI read from your photo":"Your answer";
  const explanation=s.official?'<div class="publisher">'+officialMarkup(s.item.rationale)+'</div>':'<ol class="steps">'+q.steps.map(v=>'<li>'+escape(v)+'</li>').join("")+'</ol>';
  const message='<section class="reward" role="status"><strong>'+(r.correct?"+1 point":"0 points")+'</strong><span>'+feedbackMessage(r.correct,s.index)+'</span></section>';
  timedView(r.correct?"Correct":"Incorrect",stepLabel(),message+'<p class="lead">'+answerLabel+' <strong>'+escape(s.answer)+'</strong> · Verified answer <strong>'+escape(expected)+'</strong></p><section class="panel"><h2>'+(s.official?"Official explanation":"Solution")+'</h2>'+explanation+'</section>'+(s.official?sourceCredit:"")+(r.note?'<p>'+escape(r.note)+'</p>':'')+performancePanel+'<div class="actions">'+button("retry","Try Again")+button("next",s.reviewing?"Back to Try Again":last?"Finish Practice":"Next Question",true)+'</div>');
  showPerformance(s.measurement);
  if(!r.correct){
    const original=document.querySelector(".reward").nextElementSibling.nextElementSibling;
    const question=s.official?(s.item.stimulus||"")+s.item.stem+(s.item.answerOptions||[]).map((o,i)=>String.fromCharCode(65+i)+". "+o.content).join(" "):q.statement+" "+(q.display||"");
    const plain=html=>new DOMParser().parseFromString(html,"text/html").body.textContent.slice(0,4000);
    const body={question:plain(question),answer:s.answer,verified:expected,rationale:original.textContent.slice(0,4000)};
    desktopRequest("explain",JSON.stringify(body)).then(reply=>reply.json()).then(data=>{
      if(!original.isConnected || !data.explanation)return;
      const heading=document.createElement("h2"),paragraph=document.createElement("p");
      heading.textContent="Qwen explanation";paragraph.textContent=data.explanation;
      original.append(heading,paragraph);
    }).catch(()=>{}); // The verified solution above is available offline.
  }
  bind("retry",newQuestion);
  bind("next",()=>{if(last)return go("progress");s.index++;newQuestion();});
}
async function progress(){
  let attempts;
  try{await settleFinishedMocks(mathMocks);attempts=Object.keys(localStorage).filter(k=>k.startsWith(keyPrefix)).map(k=>JSON.parse(localStorage.getItem(k))).filter(Boolean).sort((a,b)=>b.at-a.at);}catch{view("Practice progress","Practice workbook",'<p role="alert">Could not load progress from this browser.</p>');return;}
  const total=attempts.length,right=attempts.filter(a=>a.correct).length,distinct=new Set(attempts.map(a=>a.id)).size;
  const stat=(v,caption)=>'<div class="stat"><b>'+v+'</b><span>'+caption+'</span></div>';
  const rows=topics.map(t=>{const group=attempts.filter(a=>a.topic===t),ok=group.filter(a=>a.correct).length;return '<div class="statline"><strong>'+t+'</strong><span>'+(group.length?ok+'/'+group.length+' correct ('+Math.round(ok/group.length*100)+'%)':"No attempts")+'</span></div>';}).join("");
  const latest=new Map();
  for(const attempt of attempts)if(!latest.has(attempt.id))latest.set(attempt.id,attempt);
  const records=new Map(bank.map(q=>[q.id,q]));
  for(const [topic,list] of Object.entries(catalog))for(const q of list)records.set(q.id,{...q,topic});
  for(const form of mathMocks)for(const items of form.modules)for(const q of items)records.set(q.id,q);
  const missed=[...latest.values()].filter(a=>!a.correct && records.has(a.id)).map(a=>records.get(a.id));
  const practiceRows=missed.map((q,i)=>'<li><span><strong>'+escape(q.title)+'</strong><small>'+escape(q.topic)+' · '+escape(q.id)+(latest.get(q.id).source==="math-mock"?' · Mock '+escape(latest.get(q.id).test)+' · Module '+escape(latest.get(q.id).module)+' · Question '+escape(latest.get(q.id).position):'')+'</small></span><button data-retry="'+i+'" aria-label="Retry '+escape(q.title)+'">Retry</button></li>').join("");
  const queue='<section class="panel"><h2>Try Again</h2>'+(practiceRows?'<p class="muted">These questions come off your list when you answer them correctly.</p><ul class="retry-list">'+practiceRows+'</ul>':"")+(!practiceRows?'<p class="muted">You’re caught up. Questions you miss will appear here.</p>':"")+'</section>';
  const recent=attempts.slice(0,12).map(a=>'<li><strong>'+escape(a.id)+'</strong> · '+escape(a.correct?"Correct":a.source==="math-mock"?(a.answer?"Incorrect":"Unanswered"):a.mistake||"Incorrect · mistake unconfirmed")+' · Answer '+escape(a.answer||"—")+(Number.isFinite(a.gradingMs)?' · Grading ' + a.gradingMs + ' ms':'')+(Number.isFinite(a.elapsedMs)?' · Time '+formatElapsed(a.elapsedMs):'')+'<time>'+escape(new Date(a.at).toLocaleString())+'</time></li>').join("");
  view("Practice progress","Practice workbook",'<div class="stats earned-stats">'+stat(totalPoints(),"Points earned")+stat(distinct,"Questions attempted")+stat(right+"/"+total,"Attempts correct")+stat(total?Math.round(right/total*100)+"%":"—","Accuracy")+'</div>'+queue+'<section class="panel"><h2>By topic</h2>'+rows+'</section><h2>Recent attempts</h2>'+(recent?'<ul class="recent">'+recent+'</ul>':'<p class="muted">Your results will appear here after you confirm an answer.</p>'));
  document.querySelectorAll("[data-retry]").forEach(el=>el.onclick=()=>{
    const q=missed[Number(el.dataset.retry)];
    session={list:[q],index:0,official:!!q.externalId,reviewing:true};newQuestion();
  });
}
function settingsPage(){
  const theme='<section class="panel"><h2>Appearance</h2><div class="setting"><label for="theme">Color theme</label><select id="theme">'+[["light","Light"],["dark","Dark"],["system","Use device setting"]].map(([v,label])=>'<option value="'+v+'" '+(window.tutorTheme.choice===v?"selected":"")+'>'+label+'</option>').join("")+'</select></div></section>';
  const sync='<section class="panel"><h2>Cloud submissions</h2><p id="cloudStatus" role="status">Checking local records…</p><p id="deviceMetrics"></p><button id="syncRefresh">Refresh status</button></section>';
  const textSize='<section class="panel"><h2>Text size</h2><p id="textSizeHelp">Enlarge interface text, questions, answers, and explanations up to 200%. Your choice is saved on this device.</p><div class="setting"><label for="textSize">Text size</label><select id="textSize" aria-describedby="textSizeHelp">'+[100,125,150,175,200].map(size=>'<option value="'+size+'" '+(window.tutorTextSize.choice===size?'selected':'')+'>'+size+'%'+(size===100?' (default)':'')+'</option>').join('')+'</select></div></section>';
  view("Settings","Practice workbook",theme+textSize+sync+button("done","Done",true));
  const status=$("cloudStatus");
  async function refresh(){
    try {
      const info=await (await desktopRequest("sync-status")).json();
      status.textContent=info.synced+" acknowledged · "+info.pending+" pending. "+(info.message || (info.configured?"Background sync enabled.":"Run configure_cloud.py to connect this Pi."));
      const metrics=info.metrics;
      const device=$("deviceMetrics");
      if(device && status.isConnected){
        const parts=[info.pendingBytes+" bytes of queued answers"];
        if(metrics.ramTotal)parts.push((metrics.ramUsed/2**30).toFixed(2)+" GiB of system RAM in use");
        if(metrics.sent!=null)parts.push(metrics.sent+" network bytes sent and "+metrics.received+" received across this device since boot");
        device.textContent=parts.join(" · ");
      }
    } catch(e) {status.textContent=e.message;}
  }
  bind("syncRefresh",refresh);refresh();
  $("theme").onchange=e=>window.tutorTheme.set(e.target.value);
  $("textSize").onchange=e=>window.tutorTextSize.set(e.target.value);
  bind("done",()=>go("home"));
}
function render(){
  closeMock?.();closeMock=null;
  if(activeRequest){activeRequest.abort();activeRequest=null;}
  let route=location.hash.slice(1)||"home";
  if(["question","scan","review","feedback"].includes(route)){
    if(!session)route="topics";
    else if(session.result)route="feedback";
    else if(session.official&&!session.item)route="question";
    else if(route==="review"&&!session.photo)route="scan";
    else if(route==="feedback")route="question";
  }
  const pages={home,topics:choose,tests:testsPage,question,scan,review:()=>gradePhoto(session),feedback,progress,settings:settingsPage};
  const mock=mathMocks.find(f=>route==="math-mock-"+f.number);
  if(mock)pages[route]=()=>{
    try{closeMock=openMathMock(mock,view,escape);}catch{view("Math mock test "+mock.number,"SAT Math",'<p role="alert">The saved test could not be opened. Check that browser storage is available and reload.</p>');}
  };
  if(!Object.hasOwn(pages,route))route="home";
  if(location.hash!=="#"+route)history.replaceState(null,"","#"+route);
  if(route==="home")session=null;
  document.querySelectorAll("nav a").forEach(a=>{if(a.hash==="#"+(mock?"tests":route))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  pages[route]();
}
document.querySelector("dialog").addEventListener("close",()=>{$("enlargedPhoto").removeAttribute("src");});
bind("closeDialog",()=>document.querySelector("dialog").close());
async function start(){
  try{
    [bank,catalog,mathMocks]=await Promise.all(["questions.json","official-catalog.json","math-mocks.json"].map(async path=>{
      const response=await fetch("./"+path);if(!response.ok)throw Error();return response.json();
    }));
  }catch{$("main").innerHTML='<h1>SAT Math Tutor</h1><p>The question bank could not be loaded. Refresh the page to try again.</p>';return;}
  try { await restoreHistory(); await settleFinishedMocks(mathMocks); }
  catch(error) { $("main").textContent="Could not open saved progress. Restart the app after checking disk space. "+error.message;return; }
  window.addEventListener("hashchange",render);render();
  window.addEventListener("storage",e=>{if(location.hash==="#progress"&&(!e.key||(e.key.startsWith(keyPrefix)||e.key.startsWith("sat-tutor:test-point:")||e.key.startsWith("sat-tutor:test-review:"))))progress();});

}
start();
