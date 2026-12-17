import {saveRows} from "./journal.mjs";
import {loadOfficialQuestion, officialMarkup, checkOfficial} from "./official.mjs";
import {attemptPrefix, creditTest} from "./rewards.mjs";
const duration = 35*60*1000;
const formKey = n => "sat-tutor:math-mock:v1:"+n+":";
const $ = id => document.getElementById(id);
const parse = key => JSON.parse(localStorage.getItem(key));
const save = (key,v) => localStorage.setItem(key,JSON.stringify(v));
const correct = (q,answer) => {try{return !!answer.trim() && checkOfficial(q,answer.trim());}catch{return false;}};
const digits = seconds => Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");

export function mockStatus(number){
  const prefix=formKey(number),run=parse(prefix+"run");
  if(!run)return "Start test";
  const second=parse(prefix+run+":m1");
  return second && (second.end || second.deadline<=Date.now())?"View results":"Resume test";
}

async function persistModule(form,run,m,end) {
  const base=formKey(form.number)+run+":m"+m;
  const rows=form.modules[m].map((q,i)=>{
    const id=run+"-"+q.id;
    const answer=localStorage.getItem(base+":a"+i)||"";
    const older=parse(attemptPrefix+id);
    const record=older || {id:q.id,topic:q.topic,answer,correct:correct(q,answer),at:end,source:"math-mock",
      test:form.number,module:m+1,position:i+1,elapsedMs:Number(localStorage.getItem(base+":t"+i)||0),run};
    return {id,record};
  });
  await saveRows(rows);
  localStorage.setItem(base+":journaled","1");
  return rows;
}

async function recordResults(form,run){
  const base=formKey(form.number)+run;
  const groups=[];
  for(let m=0;m<2;m++) groups.push(await persistModule(form,run,m,parse(base+":m"+m).end));
  const detail=groups.map(rows=>rows.map(row=>row.record.correct));
  const score=detail.flat().filter(Boolean).length;
  await saveRows([{id:run+"-result",record:{source:"mock-result",run,test:form.number,score,total:44,at:parse(base+":m1").end}}]);
  creditTest("math-"+form.number,detail);
  for(const {id,record} of groups.flat()) save(attemptPrefix+id,record);
  localStorage.setItem(base+":recorded","1");
  localStorage.setItem(base+":journaled","1");
  return detail;
}
export async function settleFinishedMocks(forms){
  for(const form of forms){
    const prefix=formKey(form.number),run=parse(prefix+"run");
    if(!run || localStorage.getItem(prefix+run+":journaled"))continue;
    const firstKey=prefix+run+":m0",first=parse(firstKey);
    if(first && !liveModule(first) && !localStorage.getItem(firstKey+":journaled")){
      if(!first.end){first.end=first.deadline;save(firstKey,first);}
      await persistModule(form,run,0,first.end);
    }
    const secondKey=prefix+run+":m1",second=parse(secondKey);
    if(second && !liveModule(second)){
      if(!second.end){second.end=second.deadline;save(secondKey,second);}
      await recordResults(form,run);
    }
  }
}
const liveModule=s=>s && !s.end && s.deadline>Date.now();

export function openMathMock(form,view,esc){
  const prefix=formKey(form.number),title="Math mock test "+form.number;
  let run=parse(prefix+"run"),module=0,index=0,tick,closed=false,controller=null,screen="";
  const cache = new Map();
  const stateKey=m=>prefix+run+":m"+m;
  function moduleOutcome(m){
    const s=state(m);
    return s && s.end===s.deadline?"Time expired for module "+(m+1)+". Your saved answers were submitted automatically.":"";
  }
  const answerKey=(m,i)=>stateKey(m)+":a"+i;
  const state=m=>run?parse(stateKey(m)):null;
  const answer=(m,i)=>localStorage.getItem(answerKey(m,i))||"";
  const list=m=>form.modules[m];
  const live=liveModule;
  const remaining=s=>Math.max(0,Math.ceil((s.deadline-Date.now())/1000));
  const button=(id,label,primary=false)=>'<button id="'+id+'"'+(primary?' class="primary"':'')+'>'+label+'</button>';
  const bind=(id,fn)=>$(id).onclick=fn;
  let visit=null;
  function endVisit(){
    if(!visit)return;
    const {key,started,deadline}=visit;
    visit=null;
    const elapsed=Math.max(0,Math.min(Date.now(),deadline)-started);
    localStorage.setItem(key,String(Number(localStorage.getItem(key)||0)+elapsed));
  }
  function page(label,html){
    endVisit();
    window.clearTimeout(tick);
    view(title,label,html);
  }
  function rememberEnd(m,byStudent=false){
    const s=state(m);
    if(!s || s.end || (!byStudent && s.deadline>Date.now()))return;
    s.end=Math.min(s.deadline,Date.now());
    save(stateKey(m),s);
  }
  function prepare(m){
    screen="ready";module=m;
    page("Module "+(m+1)+" of 2",(m && moduleOutcome(0)?'<p role="status">'+moduleOutcome(0)+'</p>':"")+'<section class="panel"><h2>'+ (m?"Ready for module 2?":"Ready to begin?")+'</h2><p>Answer 22 math questions in 35 minutes. You can revisit questions in this module until you submit it or time runs out.</p><p class="muted">The clock starts after the questions load and continues if you leave the test. Your answers save on this Pi.</p>'+button("startMockModule","Start module "+(m+1),true)+'</section>');
    bind("startMockModule",()=>loadModule(m,true));
  }
  const cached = m => cache.get(m);
  async function loadModule(m,starting){
    controller?.abort();const request=new AbortController();controller=request;
    screen="loading";module=m;
    page("Module "+(m+1)+" of 2",'<section class="panel"><h2>Loading math questions</h2><p role="status" id="mockLoad">Connecting to College Board…</p></section>');
    const timeout=window.setTimeout(()=>request.abort(),45000);
    try{
      if(!cached(m)){
        const items=new Array(list(m).length);
        let cursor=0,done=0;
        const loadNext=async()=>{
          while(cursor<items.length && !request.signal.aborted){
            const i=cursor++;
            items[i]=await loadOfficialQuestion(list(m)[i],request.signal);
            if(!closed && controller===request && $("mockLoad"))$("mockLoad").textContent=(++done)+" of "+items.length+" questions ready";
          }
        };
        await Promise.all(Array.from({length:4},loadNext));
        if(request.signal.aborted)throw Error("Load cancelled");
        cache.clear();
        cache.set(m,items);
      }
      if(closed || controller!==request)return;
      if(starting){
        const startClock=()=>{
          if(closed || controller!==request)return;
          run=parse(prefix+"run");
          if(!run){run=crypto.randomUUID();save(prefix+"run",run);}
          if(!state(m))save(stateKey(m),{deadline:Date.now()+duration,end:null});
        };
        if(window.navigator.locks)await window.navigator.locks.request(prefix+"start",startClock);
        else startClock();
        if(closed || controller!==request)return;
      }
      if(!live(state(m))){navigate();return;}
      index=Math.max(0,Math.min(21,Number(localStorage.getItem(stateKey(m)+":position"))||0));
      question();
    }catch{
      request.abort();
      if(closed || controller!==request)return;
      if(!starting && !live(state(m))){navigate();return;}
      page("Module "+(m+1),'<section class="panel"><h2>Could not open this module</h2><p>Check your connection for new questions, then try again.</p>'+button("retryLoad","Retry",true)+'</section>');
      bind("retryLoad",()=>loadModule(m,starting));
      if(!starting)tick=window.setTimeout(navigate,Math.max(1,state(m).deadline-Date.now()));
    }finally{window.clearTimeout(timeout);}
  }
  function clock(){
    return '<div class="mock-clock"><span>Module '+(module+1)+' · Time remaining</span><strong id="mockTime" role="timer" aria-live="off"></strong></div>';
  }
  function paintClock(){
    window.clearTimeout(tick);
    const s=state(module);
    if(!live(s)){navigate();return;}
    const el=$("mockTime");if(!el)return;
    const seconds=remaining(s);el.textContent=digits(seconds);el.parentElement.classList.toggle("low",seconds<=300);
    tick=window.setTimeout(paintClock,Math.min(1000,Math.max(1,s.deadline-Date.now())));
  }
  function guard(){
    if(parse(prefix+"run")!==run || !live(state(module))){navigate();return false;}
    return true;
  }
  function inputMarkup(item,chosen){
    if(item.type==="spr")return '<label for="mockAnswer">Your answer</label><input type="text" id="mockAnswer" autocomplete="off" maxlength="96" value="'+esc(chosen)+'">';
    return '<fieldset class="options"><legend>Choose your answer</legend>'+item.answerOptions.map((o,i)=>{
      const letter=String.fromCharCode(65+i);
      return '<label class="option"><input type="radio" name="mockChoice" value="'+letter+'" '+(chosen===letter?"checked":"")+'><strong>'+letter+'</strong><span class="publisher">'+officialMarkup(o.content)+'</span></label>';
    }).join("")+'</fieldset>';
  }
  function question(){
    if(!guard())return;
    screen="question";
    localStorage.setItem(stateKey(module)+":position",String(index));
    const q=cached(module)[index],items=list(module),chosen=answer(module,index);
    const label=i=>"Question "+(i+1)+(answer(module,i).trim()?" · Answered":" · Unanswered");
    const options=items.map((_,i)=>'<option value="'+i+'" '+(i===index?"selected":"")+'>'+label(i)+'</option>').join("");
    page("Question "+(index+1)+" of 22",clock()+'<section class="panel"><div class="publisher">'+officialMarkup((q.stimulus||"")+q.stem)+'</div>'+inputMarkup(q,chosen)+'<p role="alert" id="mockError" class="note"></p></section><div class="actions">'+(index>0?button("mockPrev","Previous question"):"")+(index<21?button("mockNext","Next question",true):"")+button("checkModule","Review module",index===21)+'</div><div class="jump"><label for="mockJump">Go to question</label><select id="mockJump">'+options+'</select></div>');
    visit={key:stateKey(module)+":t"+index,started:Date.now(),deadline:state(module).deadline};
    const write=value=>{
      if(!guard())return;
      try{localStorage.setItem(answerKey(module,index),value);$("mockJump").options[index].textContent=label(index);}
      catch{$("mockError").textContent="Your answer could not be saved. Allow browser storage and enter it again.";}
    };
    if(q.type==="spr")$("mockAnswer").oninput=e=>write(e.target.value);
    else document.querySelectorAll('[name="mockChoice"]').forEach(el=>el.onchange=()=>write(el.value));
    const move=i=>{if(guard()){index=i;question();}};
    $("mockJump").onchange=e=>move(Number(e.target.value));
    if($("mockPrev"))bind("mockPrev",()=>move(index-1));if($("mockNext"))bind("mockNext",()=>move(index+1));
    bind("checkModule",reviewModule);paintClock();
  }
  function reviewModule(){
    if(!guard())return;
    screen="check";
    const statuses=list(module).map((_,i)=>answer(module,i).trim()?"Answered":"Unanswered");
    const blanks=statuses.filter(s=>s==="Unanswered").length;
    page("Review module "+(module+1),clock()+'<section class="panel"><h2>'+blanks+' unanswered '+(blanks===1?"question":"questions")+'</h2><p>Select a question to revisit it. Submitting locks this module.</p><div class="mock-grid">'+statuses.map((label,i)=>'<button data-index="'+i+'" class="'+(label==="Answered"?"filled":"")+'" aria-label="Question '+(i+1)+', '+label+'">'+(i+1)+'<small>'+label+'</small></button>').join("")+'</div><div class="actions">'+button("backToMock","Keep working")+button("submitMock","Submit module "+(module+1),true)+'</div></section>');
    document.querySelectorAll("[data-index]").forEach(el=>el.onclick=()=>{index=Number(el.dataset.index);question();});
    bind("backToMock",question);bind("submitMock",()=>{if(guard()){rememberEnd(module,true);navigate();}});paintClock();
  }
  async function explanation(m,i){
    const target=$("examExplanation");const q=list(m)[i];
    target.scrollIntoView?.({block:"start"});
    target.innerHTML='<p role="status">Loading explanation…</p>';
    controller?.abort();const request=new AbortController();controller=request;
    const timeout=window.setTimeout(()=>request.abort(),18000);
    try{
      const item=cached(m)?.[i] || await loadOfficialQuestion(q,request.signal);
      if(closed||controller!==request||!target.isConnected)return;
      const choices=item.type==="mcq"?'<ol type="A">'+item.answerOptions.map(o=>'<li>'+officialMarkup(o.content)+'</li>').join("")+'</ol>':"";
      target.innerHTML='<h2>Module '+(m+1)+' · Question '+(i+1)+'</h2><div class="publisher">'+officialMarkup((item.stimulus||"")+item.stem)+choices+'</div><p><strong>Your answer</strong> '+esc(answer(m,i)||"Unanswered")+' · <strong>Correct answer</strong> '+esc(q.correct_answer.join(" or "))+'</p><div class="publisher">'+officialMarkup(item.rationale)+'</div>';
    }catch{if(!closed && controller===request)target.textContent="Could not load the explanation. Select the question again to retry.";}
    finally{window.clearTimeout(timeout);}
  }
  async function results(){
    screen="results";
    const expiry=moduleOutcome(1);
    const detail=await recordResults(form,run);
    if(closed)return;
    const counts=detail.map(group=>group.filter(Boolean).length);
    const groups=form.modules.map((items,m)=>'<h2>Module '+(m+1)+' · '+counts[m]+'/22</h2><div class="mock-grid">'+items.map((q,i)=>'<button data-result="'+m+','+i+'">'+(i+1)+'<small>'+(detail[m][i]?"Correct":answer(m,i).trim()?"Incorrect":"Unanswered")+'</small></button>').join("")+'</div>').join("");
    page("Test results",(expiry?'<p role="status">'+expiry+'</p>':"")+'<section class="panel"><h2>' + (counts[0]+counts[1])+' of 44 correct</h2><p>Select a question to see your answer and College Board’s explanation. Missed questions are also saved in Progress.</p><a class="testlink" href="#progress">Open Progress</a></section>'+groups+'<section id="examExplanation" aria-live="polite"></section><div class="actions">'+button("retakeMock","Retake this test")+'</div>');
    document.querySelectorAll("[data-result]").forEach(el=>el.onclick=()=>{const [m,i]=el.dataset.result.split(",").map(Number);explanation(m,i);});
    bind("retakeMock",()=>{
      page("Retake this test",'<section class="panel"><p>Start a fresh attempt with the same 44 questions. Earlier answers stay in your practice history.</p><div class="actions">'+button("keepResults","Back to results")+button("newRun","New attempt",true)+'</div></section>');
      bind("keepResults",navigate);bind("newRun",()=>{if(parse(prefix+"run")===run){run=crypto.randomUUID();save(prefix+"run",run);}navigate();});
    });
  }
  async function navigate(){
    try {
    if(closed)return;
    endVisit();
    run=parse(prefix+"run");
    for(let m=0;m<2;m++){
      rememberEnd(m);
      const s=state(m);
      if(!s){prepare(m);return;}
      if(live(s)){loadModule(m,false);return;}
      await persistModule(form,run,m,s.end);
      if(closed)return;
    }
    await results();
    } catch(error){
      if(closed)return;
      page("Save module",'<p role="alert">'+esc(error.message)+'</p>'+button("retrySave","Retry save",true));
      bind("retrySave",navigate);
    }
  }
  const sync=e=>{
    if(!e.key || e.key===prefix+"run" || [stateKey(0),stateKey(1)].includes(e.key))navigate();
    else if(screen==="question" && e.key===answerKey(module,index))question();
  };
  const wake=()=>{if(!closed && (screen==="question"||screen==="check"))paintClock();};
  window.addEventListener("storage",sync);document.addEventListener("visibilitychange",wake);window.addEventListener("pageshow",wake);
  navigate();
  window.addEventListener("pagehide",endVisit);
  return ()=>{endVisit();window.removeEventListener("pagehide",endVisit);closed=true;controller?.abort();window.clearTimeout(tick);window.removeEventListener("storage",sync);document.removeEventListener("visibilitychange",wake);window.removeEventListener("pageshow",wake);};
}
