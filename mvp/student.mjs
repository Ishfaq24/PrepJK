import {renderContext} from './formats.mjs';
import {retryQuestion,correctionNote,reportForm,openReports} from './reports-ui.mjs';
import {questionClock,mergeDraft,recoveryQueue,pendingQuestions,edits,synchronize} from './offline.mjs';
let queue;
let confirmed,lastSave;
let retryAt=0,conflict=false,expires=0;
const view=document.querySelector('#view'),notice=document.querySelector('[role=alert]');
const nav=document.querySelector('nav');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let active,timer,pending=false,dirty=false;
const button=(action,label,id='',style='btn')=>
  `<button class="${style}" data-do="${action}" data-id="${id}">${label}</button>`;
async function api(path,body,method=body?'POST':'GET'){
  const r=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:method==='PUT'?AbortSignal.timeout(5000):(path==='/dashboard'||path.startsWith('/attempts/'))?AbortSignal.timeout(20000):undefined});
  if(r.status===401 && path!=='/login'){
    login();
    if(path==='/dashboard')return null;
  }
  const data=await r.json().catch(()=>null);
  if(!r.ok)throw Object.assign(new Error(data?.error||'Request failed (HTTP '+r.status+').'),{status:r.status});
  if(!data||typeof data!=='object')throw Error('Unexpected server response. Please retry.');
  const attempt=path.match(/^\/attempts\/([^/]+)(?:\/submit)?$/);
  if(attempt&&(data.id!==attempt[1]||!Number.isSafeInteger(data.seq)||
    (data.waiting&&(!Number.isFinite(data.deadline)||data.submittedAt==null))||
    (data.result&&(!Array.isArray(data.result.rows)||!Number.isFinite(data.result.score)))||
    (path.endsWith('/submit')&&!data.waiting&&!data.result)||
    (!data.waiting&&!data.result&&(!data.questions?.[data.index]||!data.responses||!Array.isArray(data.review)))))
    throw Error('Invalid attempt response. Please retry.');
  return data;
}
const timing=questionClock();
const timingKey=id=>'prepjk.time.'+id;
function checkpoint(){
  timing.pause();
  if(active)try{sessionStorage.setItem(timingKey(active.id),JSON.stringify(timing.snapshot()));}catch{}
}
function resumeClock(){
  if(active)timing.show(active.index,!document.hidden&&!document.querySelector('#finish')?.open);
}
document.addEventListener?.('visibilitychange',()=>document.hidden?checkpoint():resumeClock());
globalThis.addEventListener?.('pagehide',checkpoint);
globalThis.addEventListener?.('pageshow',resumeClock);
function reset(){
  timing.pause();
  globalThis.onresize=null;
  clearInterval(timer);
  active=null;
  conflict=false;
  dirty=false;
  nav.hidden=false;
}
function login(mode='login',email=''){
  reset();
  nav.hidden=true;
  notice.hidden=true;
  const registering=mode==='register';
  view.innerHTML=`<div class="instructions"><form class="card" data-mode="${mode}" novalidate>
    <span class="tag">Student practice</span><h1>${registering?'Create your account':'Welcome to PrepJK'}</h1>
    <p>${registering?'Save your progress and review scores across sessions.':'Sign in to resume timed practice and review previous scores.'}</p>
    <p class="spaced"><label>Email<br><input type="email" name="email" autocomplete="email" required></label></p>
    <p class="spaced"><label>Password<br><input type="password" name="password" autocomplete="${registering?'new-password':'current-password'}" aria-describedby="password-help" required></label></p>
    ${registering?'<p class="spaced"><label>Invitation code (if required)<br><input name="invite" maxlength="32" autocomplete="off"></label></p>':''}
    <p id="password-help"  class="muted">Use 12 to 256 characters.</p>
    <div class="actions"><button type="submit" class="btn">${registering?'Create account':'Sign in'}</button>
    <button type="button" class="btn outline" data-do="auth" data-id="${registering?'login':'register'}">${registering?'Back to sign in':'Create account'}</button></div>
    ${registering?'':'<button type="button" class="textbtn" data-do="reset">Forgot password?</button>'}
    <p class="muted">Use a unique password for your PrepJK account.</p></form></div>`;
  view.querySelector('[name=email]').value=email;
}
function resumeDetails(attempt){
  const p=attempt.progress;
  const deadline=new Date(attempt.deadline).toLocaleString('en-IN',{
    timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',second:'2-digit'
  });
  return '<div class="resume-details">'+(p?
    '<span>Question '+p.question+' of '+p.total+' &middot; '+p.answered+' answered</span>'+
    '<progress aria-label="Questions answered" value="'+p.answered+'" max="'+p.total+'"></progress>':'')+
    '<span>Ends '+esc(deadline)+' IST</span></div>';
}
function historyCards(items){
  return items.map(h=>`<article class="card resume"><div><strong>${esc(h.title)}</strong>
  <p>${h.waiting?'Results at '+new Date(h.deadline).toLocaleString():h.submittedAt===null?'Deadline '+new Date(h.deadline).toLocaleString():h.score+' / '+h.max+' marks · '+new Date(h.submittedAt).toLocaleString()}</p></div>
  ${button('open',h.submittedAt===null?'Resume':'Review',h.id)}</article>`).join('');
}
async function loadToday(panel,resumeTest){
  try{
    panel.setAttribute('aria-busy','true');
    const response=await fetch('/api/progress/today',{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error();
    const {daily,target,streak,best,week,due,quizCount,focus}=await response.json();
    if(!panel.isConnected)return;
    panel.setAttribute('aria-busy','false');
    const done=daily.at(-1).count;
    let next=button('practice','Choose a quiz','','btn outline');
    if(resumeTest)next='<p>'+esc(resumeTest.title)+' &middot; Timer running</p>'+button('open','Resume test',resumeTest.id);
    else{
      if(due){
        const count=Math.min(due,10);
        next='<p>'+due+' due for revision</p>'+button('drill','Review '+count+' now ('+count+' min)','revision');
      }else if(focus)next='';
      else if(done>=target)next=button('progress','Review your progress','','btn outline');
      else if(quizCount)next=button('drill','Start daily quiz ('+quizCount+' min)','daily');
      if(focus){
        next+='<div class="today-focus"><strong>'+esc(focus.topic)+'</strong><p>'+esc(focus.subject)+
          ' &middot; '+focus.wrong+' of '+focus.answered+' recent questions incorrect'+
          (focus.answered<5?' &middot; Limited evidence':'')+'</p><button class="btn'+(due?' outline':'')+
          '" data-do="drill" data-id="focus" data-focus="'+esc(focus.key).replaceAll('"','&quot;')+
          '">Practise topic ('+focus.count+' min)</button></div>';
      }
      if(due||focus||(quizCount&&done<target))next+='<small>Timed practice &middot; +1 correct, -0.25 wrong, 0 skipped</small>';
    }
    panel.innerHTML=`<div class="section-head"><h2>Today</h2>${button('study','Edit goal','','btn outline')}</div>
      <div class="today-metrics">
        <div><span>Daily goal</span><b>${done} / ${target}</b><progress aria-label="Daily goal" value="${Math.min(done,target)}" max="${target}"></progress>
        <small>${done>=target?'Goal reached':(target-done)+' more distinct questions'} &middot; Resets at midnight IST</small></div>
        <div><span>Streak</span><b>${streak} ${streak===1?'day':'days'}</b><small>Best &middot; ${best} ${best===1?'day':'days'}</small></div>
        <div><span>7-day accuracy</span><b>${week.answered?week.accuracy+'%':'&mdash;'}</b><small>${week.answered?week.correct+' of '+week.answered+' correct':'No answers yet'}</small></div>
      </div><div class="today-next"><h3>Up next</h3>${next}</div>`;
  }catch{
    if(!panel.isConnected)return;
    panel.setAttribute('aria-busy','false');
    panel.innerHTML='<p>Today’s summary is unavailable. Your tests are still below.</p><button class="btn outline">Retry summary</button>';
    panel.querySelector('button').onclick=()=>{
      panel.textContent='Loading your summary…';
      loadToday(panel,resumeTest);
    };
  }
}
async function home(afterAuth=false){
  let d;
  try{
    d=await api('/dashboard');
    if(d&&(!Array.isArray(d.history)||!Array.isArray(d.tests)||
      d.history.some(h=>!h?.id)||d.tests.some(t=>!t?.id||!t.title||
        (t.exam&&(!Array.isArray(t.exam.subjects)||t.exam.subjects.some(s=>!Array.isArray(s?.topics)))))))
      throw Error('Invalid dashboard response.');
  }
  catch(error){
    error.dashboard=true;
    throw error;
  }
  if(!d){
    if(afterAuth)throw new Error('Sign-in session unavailable. Allow cookies for this site and sign in again.');
    return;
  }
  reset();
  nav.innerHTML=`<button class="navlink" data-do="home">My tests</button>
    ${d.role==='admin'?'<button class="navlink" data-do="stats">Admin</button>':''}
    <button class="navlink" data-do="logout">Sign out</button>`;
  const showFilters=d.tests.some(t=>t.exam)||(d.tests.some(t=>t.sample)&&d.tests.some(t=>!t.sample));
  queue?.close();
  queue=await recoveryQueue(d.accountId);
  const waiting=d.history.find(h=>queue.load(h.id));
  if(waiting)return resume(waiting.id);
  const finished=d.history.filter(h=>h.submittedAt!==null);
  const resumeTest=d.history.filter(h=>h.submittedAt===null&&!h.waiting)
    .sort((a,b)=>a.deadline-b.deadline)[0];
  const nextTest=d.tests[0];
  const ongoing=d.history.length-finished.length;
  view.innerHTML=`<div class="workspace"><aside class="desk card"><strong>${esc(d.name||d.email)}</strong><small>${esc(d.role)}</small>
  ${d.target?`<p>Target exam · ${esc(d.target)}</p>`:''}
  <div class="desk-links" role="group" aria-label="Dashboard shortcuts">
  ${button('practice','Daily practice')}
  ${button('progress','My progress')}
  ${d.role==='student'?button('notifications','Notifications'+(d.unread?' ('+d.unread+')':'')):d.role==='admin'?button('notifications','Announcements'):''}
  ${['admin','student'].includes(d.role)?button('courses',d.role==='admin'?'Manage courses':'Test series'):''}
  ${['admin','student'].includes(d.role)?button('billing',d.role==='admin'?'Commercial dashboard':'Plans and receipts'):''}
  ${button('events','Competitions')}
  ${d.role==='student'?button('beta','Beta feedback','','btn outline'):''}
  ${['student','admin'].includes(d.role)?button('support','Support tickets','','btn outline'):''}
  ${d.role==='admin'?button('invitations','Invitations'):''}
  ${button('profile','My profile','','btn outline')}
  ${d.role==='admin'?button('stats','Admin dashboard'):''}
  ${button('study','Study plan','','btn outline')}
  ${button('reports','My reports','','btn outline')}
  ${['reviewer','admin'].includes(d.role)?button('queue','Review reports'):''}
  ${button('saved','Bookmarks','','btn outline')}
  ${['author','reviewer','admin'].includes(d.role)?button('bank','Question bank'):''}
  ${d.role==='admin'?button('exams','Manage exams')+button('mocks','Manage mocks'):''}
  </div></aside><div class="practice">
  <section class="summit"><small>JKSSB PREPARATION</small><h1>My practice</h1>
  ${resumeTest?'<div class="resume-priority"><strong>'+esc(resumeTest.title)+'</strong>'+resumeDetails(resumeTest)+
    button('open','Resume test',resumeTest.id)+'</div>':nextTest&&(!d.total||d.role!=='student')?button('start','Start '+esc(nextTest.title),nextTest.id+':'+nextTest.revision):''}
  <div class="totals"><span><b>${d.tests.length}</b> Available</span><span><b>${ongoing}</b> In progress</span><span><b>${d.total-ongoing}</b> Completed</span></div>
  <svg viewBox="0 0 400 200" aria-hidden="true"><circle cx="292" cy="68" r="43" fill="#e8d99b"/>
  <path fill="#548d83" d="M0 200L130 72 168 103 243 14 400 181V200Z"/>
  <path fill="#e2f3e9" d="M184 84L243 14 307 82 262 56 249 68 234 44 219 68 215 59Z"/>
  <path fill="#28625f" d="M0 200L119 124 157 138 210 106 256 134 350 64 400 101V200Z"/>
  <path fill="#113e40" d="M0 200L137 157 197 170 331 118 400 150V200Z"/></svg></section>
  ${d.role==='student'?'<section class="card spaced today-panel" aria-label="Daily summary">Loading your summary…</section>':''}
  ${d.role==='student'&&!d.total?`<section class="card spaced"><h2>Start your first practice session</h2>
  <p>Set a target exam in My profile, then choose a timed test below. Answers save as you go. The timer continues if you leave. After submission, review mistakes and check your study plan.</p>
  <div class="actions">${button('profile','Set target exam')}${button('study','View study plan','','btn outline')}</div></section>`:''}
  ${d.history.length?`<details class="recent" ${ongoing?'open':''}><summary>Attempt history (${d.total})</summary>
  <div id="attempt-list">${historyCards(d.history)}</div>
  ${d.next?'<button class="btn outline" id="older">Load older attempts</button>':''}</details>`:''}
  <h2 class="spaced">Practice tests</h2><p>Choose one answer per question. Unanswered questions score zero. The timer continues when you leave.</p>
  ${showFilters?`<label>Filter by exam <select id="exam-filter"><option value="">All tests</option>
  ${d.tests.some(t=>!t.exam&&!t.sample)?'<option value="general">General practice</option>':''}
  ${d.tests.some(t=>!t.exam&&t.sample)?'<option value="sample">Samples</option>':''}
  ${[...new Map(d.tests.filter(t=>t.exam).map(t=>[t.exam.id,t.exam.name]))].map(([id,name])=>`<option value="${id}">${esc(name)}</option>`).join('')}</select></label>`:''}
  <div class="catalogue">${d.tests.map(t=>`<article class="card testcard" data-exam="${t.exam?.id??(t.sample?'sample':'general')}"><span class="tag">${t.sample?'Sample':'Published mock'}</span><h3>${esc(t.title)}</h3>
  ${t.exam?`<details><summary>${esc(t.exam.name)} · Syllabus v${t.exam.revision}</summary>${t.exam.subjects.map(s=>`<p><b>${esc(s.name)}</b> · ${esc(s.topics.join(', '))}</p>`).join('')}</details>`:''}
  <p>${t.count} questions · ${t.minutes} min</p><p>+${t.marks} correct / −${t.penalty} incorrect</p>
  ${button('start','Start timed test',t.id+':'+t.revision)}</article>`).join('')}</div></div></div>`;
  const shortcuts=view.querySelector('.desk-links');
  if(shortcuts?.children?.length>4&&globalThis.matchMedia?.('(max-width:800px)').matches){
    const more=document.createElement('details');
    more.className='more-shortcuts';
    more.innerHTML='<summary>More tools</summary><div></div>';
    while(shortcuts.children.length>2)more.lastElementChild.append(shortcuts.children[2]);
    shortcuts.after(more);
  }
  const panel=view.querySelector('.today-panel');
  if(panel?.isConnected)loadToday(panel,resumeTest);
  if(d.next){
    const older=view.querySelector('#older'),list=view.querySelector('#attempt-list');
    const seen=new Set(d.history.map(h=>h.id));
    older.onclick=()=>run(async()=>{
      const page=await api(d.next);
      const fresh=page.history.filter(h=>!seen.has(h.id));
      list.insertAdjacentHTML('beforeend',historyCards(fresh));
      for(const h of fresh)seen.add(h.id);
      d.next=page.next;
      if(!d.next)older.remove();
    });
  }
  if(showFilters){
    const filter=view.querySelector('#exam-filter');
    filter.onchange=()=>{
      for(const card of view.querySelectorAll('[data-exam]'))card.hidden=!!filter.value&&card.dataset.exam!==filter.value;
    };
    filterRow(filter,'Filter by exam');
  }
}
function filterRow(select,name){
  if(!select?.options)return;
  const row=document.createElement('div');
  row.className='filter-row';
  row.setAttribute('role','group');
  row.setAttribute('aria-label',name);
  select.parentElement.classList.add('desktop-filter');
  select.parentElement.after(row);
  for(const option of select.options){
    const chip=document.createElement('button');
    chip.type='button';
    chip.textContent=option.textContent;
    chip.dataset.value=option.value;
    chip.onclick=()=>{
      select.value=option.value;
      select.dispatchEvent(new Event('change'));
      chip.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    row.append(chip);
  }
  function sync(){
    for(const chip of row.children)
      chip.setAttribute('aria-pressed',String(chip.dataset.value===select.value));
  }
  select.addEventListener('change',sync);
  sync();
  row.closest('#questions')?.addEventListener('toggle',()=>{
    const selected=row.querySelector('[aria-pressed=true]');
    if(selected)row.scrollLeft=selected.offsetLeft-8;
  });
}
async function confirmSubmission(a){
  const answered=Object.keys(a.responses).length,blank=a.questions.length-answered;
  const flagged=a.review.length,flaggedBlank=a.review.filter(id=>!(id in a.responses)).length;
  const dialog=document.querySelector('#finish');
  if(!dialog?.showModal)return confirm(`Submit this test? ${answered} answered, ${blank} unanswered, ${flagged} flagged.`);
  const sheet=view.querySelector('#questions');
  if(sheet&&'popover' in sheet&&sheet.matches(':popover-open'))sheet.hidePopover();
  dialog.querySelector('#finish-summary').innerHTML=
    `<div><b>${answered}</b> Answered</div><div><b>${blank}</b> Unanswered</div>
     <div><b>${flagged}</b> Flagged <small>(${flaggedBlank} unanswered)</small></div>`;
  dialog.querySelector('.finish-clock').textContent=view.querySelector('.timer').textContent;
  dialog.querySelector('[data-finish=blank]').hidden=!blank;
  dialog.querySelector('[data-finish=flag]').hidden=!flagged;
  dialog.returnValue='';
  const choice=await new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue);
    dialog.showModal();
  });
  if(active!==a||performance.now()>=expires)return false;
  if(choice==='blank'||choice==='flag'){
    const index=a.questions.findIndex(q=>choice==='flag'?a.review.includes(q.id):!(q.id in a.responses));
    if(index>=0){
      paletteState={};
      edit('jump',index);
      await save();
      view.querySelector('.question')?.focus({preventScroll:true});
    }
    return false;
  }
  return choice==='submit';
}
let paletteState={};
function display(a,local=false){
  reset();
  if(a.waiting||a.result){
    queue.clear(a.id,true);
    try{sessionStorage.removeItem(timingKey(a.id));}catch{}
  }
  if(a.waiting){
    view.innerHTML=`<section class="card"><h2>Submission received</h2><p>Results and standings open at ${new Date(a.deadline).toLocaleString()}.</p>${button('events','Competitions')}</section>`;
    return;
  }
  if(a.result){
    const r=a.result;
    const points=(count,rate)=>Math.round(count*rate*100)/100;
    const {marks,penalty}=a.marking;
    const elapsed=a.elapsedSeconds;
    const levels=['easy','medium','hard'];
    const groups=[...levels,'unrated'].map(level=>{
      const rows=r.rows.filter(({q})=>(levels.includes(q.difficulty)?q.difficulty:'unrated')===level);
      if(!rows.length)return '';
      const right=rows.filter(row=>row.state==='correct').length;
      const wrong=rows.filter(row=>row.state==='incorrect').length;
      const tried=right+wrong;
      return `<article class="card" data-level="${level}"><h3>${level[0].toUpperCase()+level.slice(1)}</h3>
        <strong>${tried?Math.round(100*right/tried)+'% accuracy':'No answers'}</strong>
        <p>${right} correct, ${wrong} wrong, ${rows.length-tried} skipped</p>
        <p>${(points(right,marks)-points(wrong,penalty)).toFixed(2)} marks</p></article>`;
    });
    view.innerHTML=`<h1>${esc(a.title)}</h1><div class="card result-top"><div class="score">${r.score} / ${r.max}</div>
    <p><b class="correct">${r.correct} correct</b> · <b class="incorrect">${r.incorrect} incorrect</b> · ${r.unanswered} unanswered · ${r.accuracy}% accuracy</p>
    <p class="score-math">Earned <strong>${points(r.correct,marks)}</strong> &minus; penalty <strong>${points(r.incorrect,penalty)}</strong> = <strong>${r.score}</strong> marks</p>
    <p>${r.incorrect} wrong &times; ${penalty} penalty each &middot; Elapsed ${Math.floor(elapsed/60)}m ${elapsed%60}s</p>
    <div class="actions">${r.incorrect?button('missed','Mistake notebook'):''}${button('study','Plan revision','','btn outline')}</div></div>
    ${a.rankable?`<section class="card spaced comparison"><h2>Compare your score</h2>
      <p>See your best rank for this version of the test.</p>
      ${button('ranking','View leaderboard',a.id)}<div id="ranking" aria-live="polite"></div></section>`:''}
    <h2 class="spaced">Subject breakdown</h2><div class="section-results">${Object.entries(r.subjects||{}).map(([name,x])=>{
      const tried=x.correct+x.incorrect;
      return `<article class="card"><h3>${esc(name)}</h3>
        <p>${tried} of ${x.total} attempted</p><progress max="${x.total}" value="${tried}" aria-label="Attempted"></progress>
        <p>${x.correct} correct, ${x.incorrect} wrong, ${x.unanswered} skipped</p>
        <strong>${tried?Math.round(100*x.correct/tried)+'% accuracy':'No answers'}</strong>
        <p>${(points(x.correct,marks)-points(x.incorrect,penalty)).toFixed(2)} marks &middot; ${points(x.incorrect,penalty)} lost to penalties</p></article>`;
    }).join('')}</div>
    ${groups.slice(0,3).some(Boolean)?`<h2 class="spaced">Difficulty breakdown</h2><div class="section-results difficulty-results">${groups.join('')}</div>`:''}
    ${button('progress','My progress','','btn outline')}${r.incorrect?'<button class="btn" id="retry-wrong">Retry wrong questions</button>':''}
    <section id="retry-panel" hidden></section><h2 class="spaced">Answer review</h2>${r.rows.map(({q,chosen,state,timeMs},i)=>`<article class="card review-card"><span class="tag ${state}">${state}</span>${timeMs?`<p class="muted">${Math.max(1,Math.round(timeMs/1000))} s visible${timeMs>(a.deadline-a.startedAt)/r.rows.length?' · Over the per-question budget':''}</p>`:''}
    ${renderContext(q)}<h3>${i+1}. ${esc(q.prompt)}</h3><p>Your answer · ${esc(q.options[chosen]??'Skipped')}</p>
    <p>${q.corrected||a.corrections?.some(n=>n.question===q.id)?"Original answer key":"Correct answer"} · ${esc(q.options[q.correct])}</p><p class="muted">${esc(q.explanation)}</p>
    ${correctionNote(q,a.corrections?.find(n=>n.question===q.id),esc)}
    ${a.corrections?.some(n=>n.question===q.id)?'':a.reported?.includes(q.id)?button('reports','View my reports','','btn outline'):button('report','Report question',a.id+':'+i,'btn outline')}
    <button class="btn outline" data-do="bookmark"  data-id="${a.id}" data-question="${q.id}" aria-pressed="${a.bookmarked.includes(q.id)}">${a.bookmarked.includes(q.id)?'Remove bookmark':'Bookmark'}</button></article>`).join('')}`;
    const retry=view.querySelector('#retry-wrong');
    if(retry)retry.onclick=()=>{
      const panel=view.querySelector('#retry-panel');
      panel.hidden=!panel.hidden;
      retry.textContent=panel.hidden?'Retry wrong questions':'Close retry';
      if(panel.hidden)return;
      const wrong=r.rows.filter(row=>row.state==='incorrect').map(({q})=>({q:retryQuestion(q,a.corrections)}));
      panel.innerHTML='<p>Practice uses approved corrections. Your score stays unchanged.</p>'+wrong.map(({q})=>
        `<article class="card question">${renderContext(q)}<h2>${esc(q.prompt)}</h2>
        ${q.options.map((o,i)=>`<button class="option" aria-pressed="false" data-choice="${i}">${esc(o)}</button>`).join('')}
        <p role="status"></p></article>`).join('');
      panel.querySelectorAll('article').forEach((card,i)=>{
        const {q}=wrong[i];
        card.onclick=e=>{
          const choice=e.target.closest('[data-choice]');
          if(!choice)return;
          card.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b===choice)));
          card.querySelector('[role=status]').textContent=Number(choice.dataset.choice)===q.correct?'Correct. '+q.explanation:'Incorrect. Try again.';
        };
      });
    };
    return;
  }
  if(!local){
    confirmed=structuredClone(edits(a));
    lastSave=null;
  }
  active=a;
  if(paletteState.id!==a.id)paletteState={id:a.id,subject:'',status:''};
  const subjects=[...new Set(a.questions.map(item=>item.subject))];
  const q=a.questions[a.index];
  view.innerHTML=`<div class="exam-top"><h2>${esc(a.title)}<small class="save-status" role="status">${esc(statusText(local?"Saving…":"Saved"))}</small></h2><strong class="timer"></strong></div>
  <div class="exam-grid"><article class="card question" tabindex="-1" aria-label="Question ${a.index+1} of ${a.questions.length}"><progress aria-label="Questions answered" max="${a.questions.length}" value="${Object.keys(a.responses).length}"></progress><p>Question ${a.index+1} of ${a.questions.length} &middot; ${esc(q.subject)}</p>${renderContext(q)}<h2>${esc(q.prompt)}</h2>
  ${q.options.map((o,i)=>button('answer',esc(o),i,'option'+(a.responses[q.id]===i?' selected':''))).join('')}
  <div class="qactions">${button('clear','Clear','','btn outline')}${button('mark',a.review.includes(q.id)?'Unmark':'Mark for review','','btn secondary')}
  ${a.index?button('jump','Previous',a.index-1,'btn outline'):''}${a.index+1<a.questions.length?button('jump','Next',a.index+1):button('submit','Finish test')}</div></article>
  <button class="btn sheet-trigger" popovertarget="questions">Question grid &middot; ${Object.keys(a.responses).length}/${a.questions.length} answered</button>
  <aside id="questions" class="card"><button class="btn outline sheet-trigger" popovertarget="questions">Close grid</button><p>${Object.keys(a.responses).length} answered · ${a.review.length} flagged</p>
  <div class="navigator">
    <label>Subject<select id="jump-subject"><option value="">All subjects</option>${subjects.map((name,i)=>`<option value="${i}">${esc(name)}</option>`).join('')}</select></label>
    <label>Show<select id="jump-status"><option value="">All questions</option><option value="blank">Unanswered</option><option value="flag">Flagged</option><option value="done">Answered</option></select></label>
    <small role="status"></small>
  </div>
  <div class="key"><span class="correct">&#10003; Answered</span> <span class="incorrect">&#9675; Unanswered</span> <span class="marked">&#9873; Review</span></div>
  <div class="palette">${a.questions.map((item,i)=>button('jump',i+1,i,'num'+(i===a.index?' current':'')+(item.id in a.responses?' answered':'')+(a.review.includes(item.id)?' review':''))).join('')}</div>
  ${button('submit','Submit test','','btn wide')}</aside></div>`;
  const sheet=view.querySelector('#questions');
  if(sheet && 'popover' in sheet){
    const syncSheet=()=>{
      const mobile=matchMedia('(max-width:800px)').matches;
      if(mobile!==sheet.hasAttribute('popover'))sheet.popover=mobile?'auto':null;
    };
    syncSheet();
    globalThis.onresize=syncSheet;
  }
  const finish=document.querySelector('#finish');
  finish?.querySelectorAll?.('button').forEach(b=>b.onclick=()=>finish.close(b.dataset.finish));
  view.querySelectorAll('.option').forEach((el,i)=>el.setAttribute('aria-pressed',String(a.responses[q.id]===i)));
  view.querySelectorAll('.num').forEach((el,i)=>{
    const state=['Question '+(i+1),el.classList.contains('answered')?'answered':'unanswered'];
    if(el.classList.contains('review'))state.push('flagged');
    el.setAttribute('aria-label',state.join(', '));
    if(i===a.index)el.setAttribute('aria-current','step');
  });
  const navigator=view.querySelector('.navigator');
  if(navigator?.querySelector){
    const subject=navigator.querySelector('#jump-subject'),status=navigator.querySelector('#jump-status');
    subject.value=paletteState.subject;
    status.value=paletteState.status;
    subject.onchange=status.onchange=()=>{
      paletteState.subject=subject.value;
      paletteState.status=status.value;
      let count=0;
      view.querySelectorAll('.num').forEach((el,i)=>{
        const item=a.questions[i];
        const match=(!subject.value||subjects[subject.value]===item.subject)&&
          (!status.value||(status.value==='flag'?a.review.includes(item.id):(item.id in a.responses)===(status.value==='done')));
        el.hidden=!match;
        if(match)count++;
      });
      navigator.querySelector('small').textContent=count?count+' matching questions':'No matches. Change filters.';
      const current=view.querySelector('.num.current');
      if(current&&!current.hidden){
        const palette=current.parentElement;
        palette.scrollTop+=current.getBoundingClientRect().top-palette.getBoundingClientRect().top-palette.clientHeight/2;
      }
    };
    subject.onchange();
    filterRow(subject,'Subject');
    filterRow(status,'Answer status');
  }
  sheet?.addEventListener?.('toggle',event=>{
    if(event.newState==='open'){
      sheet.querySelector('.sheet-trigger')?.focus({preventScroll:true});
      const current=sheet.querySelector('.num.current:not([hidden])');
      current?.scrollIntoView({block:'nearest'});
    }
  });
  if(!local){expires=performance.now()+a.deadline-a.now;retryAt=0;}
  dirty=local;
  if(!local){
    let cached;
    try{cached=JSON.parse(sessionStorage.getItem(timingKey(a.id)));}catch{}
    timing.load(a.questions.length,expires,a.timeMs,cached);
  }
  resumeClock();
  function tick(initial=false){
    const s=Math.max(0,Math.ceil((expires-performance.now())/1000));
    view.querySelector('.timer').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
    const clock=view.querySelector('.timer');
    clock.classList?.toggle('warning',s<=600 && s>300);
    clock.classList?.toggle('urgent',s<=300);
    if(finish?.open)finish.querySelector('.finish-clock').textContent=clock.textContent;
    if(!s)finish?.close?.('expired');
    if(!s)view.querySelector('.exam-grid').inert=true;
    if(!initial&&!pending&&Date.now()>=retryAt){
      if(dirty&&!conflict)run(save);
      else if(!s){
        retryAt=Date.now()+5000;
        run(()=>resume(a.id));
      }
    }
  }
  timer=setInterval(tick,1000);
  tick(true);
}
function warning(text){
  notice.hidden=false;
  notice.textContent=text+' ';
}
function accept(remote,draft){
  if(!remote.result&&!remote.waiting)queue.clear(remote.id);
  display(remote);
  if(remote.result&&draft&&JSON.stringify(remote.responses)!==JSON.stringify(draft.responses)){
    warning('The test closed before all changes reached the server. Only confirmed answers were scored.');
  }
}
async function resume(id){
  const remote=await api('/attempts/'+id);
  const draft=queue.load(id);
  if(!draft||remote.result||remote.waiting)return accept(remote,draft);
  display(remote);
  // Rehydrate only editable fields after the server verifies ownership.
  if(!Number.isInteger(draft.index)||!remote.questions[draft.index]||
     !Array.isArray(draft.review)||!draft.responses||!Number.isInteger(draft.seq)){
    queue.clear(id);
    warning('The local draft was unreadable. Showing the server copy.');
    return;
  }
  if(draft.base?.seq===draft.seq&&draft.base.responses&&Array.isArray(draft.base.review))
    confirmed=draft.base;
  remote.inFlight=draft.inFlight;
  Object.assign(remote,edits(draft));
  display(remote,true);
  await save();
}
function statusText(message){
  const count=pendingQuestions(active,confirmed);
  const changes=count?' · '+count+' question'+(count===1?'':'s')+' pending':'';
  return message+changes+(lastSave?' · Last saved '+lastSave:'');
}
function saveStatus(message){
  const label=view.querySelector('.save-status');
  if(label&&active)label.textContent=statusText(message);
}
let noticeVersion=0;
function offlineNotice(write){
  const version=++noticeVersion;
  showOffline('pending');
  write.then(state=>{
    if(version===noticeVersion&&active&&dirty&&!saving&&!conflict)showOffline(state);
  });
}
function showOffline(stored){
  saveStatus(globalThis.navigator?.onLine===false?'Offline · Unsynced':'Waiting to sync');
  const text=expires<=performance.now()
    ?'Time is up. Waiting for the server result. Unconfirmed answers may be excluded.'
    :(stored==='device'?'Changes saved on this device.':stored==='tab'?'Changes saved in this tab.':stored==='pending'?'Saving locally.':'Changes in memory only. Do not reload.')+
      ' Retrying automatically. Reconnect before time runs out for changes to count.';
  warning(text);
  notice.insertAdjacentHTML('beforeend',button('retry','Retry now'));
}
let saving=false,saveAgain=false,submitRequested=false;
function edit(action,id){
  const a=active,q=a.questions[a.index];
  if(action==='answer')a.responses[q.id]=Number(id);
  if(action==='clear')delete a.responses[q.id];
  if(action==='jump')a.index=Number(id);
  if(action==='mark')a.review=a.review.includes(q.id)?a.review.filter(x=>x!==q.id):[...a.review,q.id];
  display(a,true);
  if(action==='jump'){
    view.scrollIntoView?.({behavior:'instant'});
    view.querySelector('.question')?.focus?.({preventScroll:true});
  }else{
    view.querySelector('[data-do="'+action+'"][data-id="'+id+'"]')?.focus?.({preventScroll:true});
  }
}
async function resolveConflict(){
  const local=active;
  const remote=await api('/attempts/'+local.id);
  if(remote.result||remote.waiting)return accept(remote,local);
  const {changes,conflicts}=mergeDraft(confirmed,local,remote);
  const prompt=conflicts.length
    ?'Use this tab’s answers for these differences?\n'+conflicts.join('\n')
    :'Combine this tab’s edits with the latest server answers?';
  if(!confirm(prompt+'\nOther server edits will be kept. Cancel to keep reviewing.'))
    throw Error('Local changes retained.');
  confirmed=structuredClone(edits(remote));
  Object.assign(remote,changes);
  display(remote,true);
  await save();
}
async function save(){
  const a=active;
  saving=true;
  saveStatus('Saving…');
  view.inert=false;
  dirty=true;
  try{
    do{
      saveAgain=false;
      const draft=structuredClone(edits(a));

      queue.stage(a,a.inFlight,confirmed);
      if(globalThis.navigator?.onLine===false)throw new Error('Offline');
      // Keep the request immutable for conflict checks while the student edits.
      const remote=await synchronize((path,body,method)=>api(path,body?{...body,timeMs:timing.snapshot()}:body,method),a.id,draft,a.inFlight,next=>{
        a.seq=next.seq;
        a.inFlight=next;
        queue.stage(a,next,confirmed);
      });
      if(remote.result||remote.waiting)return accept(remote,a);
      confirmed=structuredClone(edits(remote));
      lastSave=new Date().toLocaleTimeString('en-GB');
      delete a.inFlight;
      a.seq=remote.seq;
    }while(saveAgain);
    queue.clear(a.id);
    saveStatus('Saved');
    dirty=false;
    conflict=false;
    retryAt=0;
  }catch(error){
    if(!active)throw error;
    retryAt=Date.now()+5000;
    conflict=error.status>=400&&error.status<500;
    if(conflict){
      saveStatus(error.status===409?'Conflict · Not saved':'Save failed');
      throw error;
    }
    offlineNotice(queue.stage(a,a.inFlight,confirmed));
  }finally{
    saving=false;
  }
}
async function submit(){
  if(dirty)await save();
  const a=active;
  if(!a||dirty)return;
  timing.pause();
  if(!await confirmSubmission(a)){resumeClock();return;}
  try{
    display(await api('/attempts/'+a.id+'/submit',{seq:a.seq,timeMs:timing.snapshot()}));
  }catch(error){
    resumeClock();
    if(error.status!==409)throw error;
    // This tab had no unsaved edits. Require a new confirmation for the changed answers.
    await resume(a.id);
    if(active)warning('Answers changed in another tab. Review the updated answers before submitting again.');
  }
}
globalThis.addEventListener?.('online',()=>{
  if(active&&dirty&&!pending&&!conflict)run(save);
});
async function run(fn){
  if(pending)return;
  const previous=view.firstElementChild;
  const wasActive=active;
  const focused=document.activeElement;
  const current=view.querySelector('.num.current')?.dataset?.id;
  pending=true;
  const status=document.querySelector('#request-status');
  const slow=status&&fn!==save?setTimeout(()=>{
    status.textContent='Still loading. Please wait.';
  },800):null;
  view.inert=fn!==save;
  nav.inert=true;
  notice.hidden=true;
  try{await fn();}
  catch(e){
    notice.hidden=false;
    notice.textContent=e.message+' ';
    if(dirty&&active){
      notice.append('Save unconfirmed. ');
      notice.insertAdjacentHTML('beforeend',(conflict&&active.seq===confirmed.seq?button('merge','Compare and combine'):'')+button('retry','Retry save')+button('reload','Reload server copy','','btn outline'));
      if(conflict)notice.scrollIntoView?.({block:'center'});
    }else if(e.dashboard){
      notice.textContent='Could not load your tests. Check your connection and try again. ';
      notice.insertAdjacentHTML('beforeend',button('home','Retry'));
    }else if(!nav.hidden)notice.insertAdjacentHTML('beforeend',button('home','Return to my tests'));
  }finally{
    clearTimeout(slow);
    if(status)status.textContent='';
    pending=false;
    view.inert=false;
    nav.inert=false;
    if(fn===submit&&active&&active===wasActive&&notice.hidden&&performance.now()<expires){
      const trigger=view.querySelector('.exam-grid>.sheet-trigger');
      const target=trigger?.getClientRects?.().length?trigger:focused;
      if(target?.isConnected)target.focus();
    }
    if(submitRequested){
      submitRequested=false;
      if(active&&!dirty)run(submit);
    }else if(previous!==view.firstElementChild&&active!==wasActive){
      const question=view.querySelector('.question');
      if(question && current!==undefined && current===view.querySelector('.num.current')?.dataset?.id){
        const action=focused?.dataset.do;
        if(['answer','mark','clear'].includes(action))
          view.querySelector('[data-do="'+action+'"][data-id="'+focused.dataset.id+'"]')?.focus({preventScroll:true});
      }else if(question){
        view.scrollIntoView({behavior:'instant'});
        question.focus({preventScroll:true});
      }else if(notice.hidden){
        window.scrollTo(0,0);
      }
    }
  }
}
document.addEventListener('submit',e=>{
  e.preventDefault();
  const form=e.target;
  const mode=form.dataset.mode;
  if(pending || !['login','register'].includes(mode))return;
  const email=form.elements.email.value.trim();
  const password=form.elements.password.value;
  function invalid(field,message){
    notice.textContent=message;
    notice.hidden=false;
    field.focus();
  }
  if(!form.elements.email.validity.valid || email.length>254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return invalid(form.elements.email,'Enter a valid email address.');
  if(password.length<12 || password.length>256)
    return invalid(form.elements.password,'Password must contain 12 to 256 characters.');
  return run(async()=>{
    await api('/'+mode,{email,password,invite:form.elements.invite?.value.trim()||undefined});
    await home(true);
  });
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');
  if(!b)return;
  const {do:action,id}=b.dataset;
  if(action==='auth'){
    login(id,view.querySelector('[name=email]').value);
    if(id==='register'){
      const input=view.querySelector('[name=invite]');
      if(input?.parentElement)api('/registration').then(({inviteOnly})=>{
        input.parentElement.firstChild.textContent=inviteOnly?'Invitation code (required)':'Invitation code (optional)';
        input.required=inviteOnly;
      }).catch(()=>{});
    }
    return;
  }
  if(active&&['answer','clear','jump','mark','submit'].includes(action)){
    if(performance.now()>=expires)return;
    if(conflict){
      notice.scrollIntoView?.({block:'center'});
      notice.querySelector?.('button')?.focus();
      return;
    }
    if(action==='submit'){
      if(saving)submitRequested=true;
      else run(submit);
      return;
    }
    if(saving){
      edit(action,id);
      queue.stage(active,active.inFlight,confirmed);
      saveAgain=true;
      return;
    }
    if(pending)return;
    const offline=dirty;
    edit(action,id);
    if(offline)offlineNotice(queue.stage(active,active.inFlight,confirmed));
    else run(save);
    return;
  }
  if(dirty&&!['retry','reload','merge'].includes(action))return;
  run(async()=>{
    if(action==='ranking'){
      const data=await api('/rankings/'+id);
      const {total,minimum,best,attempt,average,top,meanAccuracy,leaders,revision}=data;
      const delta=n=>(n>0?'+':'')+n.toFixed(2);
      const area=view.querySelector('#ranking');
      b.textContent='Refresh leaderboard';
      area.innerHTML=`<p class="spaced">Version ${revision} &middot; ${total} student${total===1?'':'s'} &middot; Best score per student</p>
        <p>This attempt <b>${attempt}</b> &middot; Personal best <b>${best.score}</b></p>
        ${total<minimum?`<p class="rank-pending">Rankings appear once ${minimum} students complete this version. ${minimum-total} more needed.</p>`:`
          <div class="rank-grid">${[['Your rank',best.rank+' / '+total],['Percentile',best.percentile],['Average score',average],['Top score',top]].map(([label,value])=>`<div>${label}<strong>${value}</strong></div>`).join('')}</div>
          <p>Your best is ${delta(best.score-average)} marks relative to the average. Your accuracy was ${best.accuracy}% compared with ${meanAccuracy}% overall.</p>
          <p class="muted">Equal scores share rank. Percentile counts students at or below your best score. The earliest started attempt breaks personal ties.</p>
          <h3 class="spaced">Leaderboard</h3>
          <div class="admin-scroll"><table><thead><tr><th>Rank</th><th>Student</th><th>Score</th><th>Accuracy</th><th>Percentile</th></tr></thead><tbody>
          ${[...leaders,...(best.position>20?[best]:[])].map(r=>`<tr class="${r.mine?'my-rank':''}"><td>${r.rank}</td><td>${r.mine?'You':'Student '+r.position}</td><td>${r.score}</td><td>${r.accuracy}%</td><td>${r.percentile}</td></tr>`).join('')}
          </tbody></table></div>${total>20?'<p>First 20 students plus your position if outside the top 20.</p>':''}`}`;
      return;
    }
    if(action==='practice'){
      const {practiceScreen}=await import('./practice-ui.mjs');
      return practiceScreen(view,api);
    }
    if(action==='drill'){
      const entry=await api('/practice',{mode:id,focus:b.dataset.focus});
      return resume(entry.id);
    }
    if(action==='events'){
      const {openEvents}=await import('./events-ui.mjs');
      return openEvents(view,api,run,esc,resume);
    }
    if(action==='billing'){
      const {billingScreen}=await import('./course-ui.mjs');
      return billingScreen(view,api,run,esc);
    }
    if(action==='courses'){
      const {courseScreen}=await import('./course-ui.mjs');
      return courseScreen(view,api,run,esc);
    }
    if(action==='notifications'){
      const {noticeScreen}=await import('./account-ui.mjs');
      return noticeScreen(view,api,run,esc);
    }
    if(['support','invitations'].includes(action)){
      const {accessScreen}=await import('./account-ui.mjs');
      return accessScreen(action,view,api,run,esc);
    }
    if(action==='beta'){
      const {betaScreen}=await import('./account-ui.mjs');
      return betaScreen(view,api,run);
    }
    if(action==='stats'){
      reset();
      const {openAdmin}=await import('./admin-ui.mjs');
      return openAdmin(view,api,run,esc);
    }
    if(['profile','reset'].includes(action)){
      const {accountScreen}=await import('./account-ui.mjs');
      return accountScreen(action,view,api,run,login,esc);
    }
    if(['progress','saved','study','missed'].includes(action)){
      const {openProgress}=await import('./progress-ui.mjs');
      return openProgress(view,api,esc,action,run);
    }
    if(action==='report'){
      const [attempt,index]=id.split(':');
      const a=await api('/attempts/'+attempt);
      return reportForm(view,api,run,esc,attempt,a.result.rows[index].q);
    }
    if(action==='reports'||action==='queue')return openReports(view,api,run,esc,action==='queue');
    if(action==='bookmark'){
      const saved=b.getAttribute('aria-pressed')!=='true';
      await api('/bookmarks',{attempt:id,question:b.dataset.question,saved},'PUT');
      b.setAttribute('aria-pressed',String(saved));
      b.textContent=saved?'Remove bookmark':'Bookmark';
      b.dispatchEvent(new CustomEvent('bookmarkchange',{bubbles:true,detail:{saved}}));
      return;
    }
    if(action==='exams'){
      const {openExams}=await import('./exam-ui.mjs');
      return openExams(view,api,run,esc);
    }
    if(action==='mocks'){
      const {openMocks}=await import('./mock-ui.mjs');
      return openMocks(view,api,run,esc);
    }
    if(action==='bank'){
      const {openBank}=await import('./bank-ui.mjs');
      return openBank(view,api,run,esc,filterRow);
    }
    if(action==='home'){if(active)checkpoint();return home();}
    if(action==='logout-all'){
      if(!confirm('Sign out on every device, including this one?'))return;
      await api('/logout-all',{});
      await queue.logout();
      return login();
    }
    if(action==='logout'){await api('/logout',{});await queue.logout();return login();}
    if(action==='start'){
      const [testId,revision]=id.split(':');
      return display(await api('/attempts',{testId,revision:Number(revision)}));
    }
    if(action==='open')return resume(id);
    if(action==='merge'&&active&&conflict)return resolveConflict();
    if(action==='reload'){
      if(confirm('Discard pending changes and load the server copy?'))return accept(await api('/attempts/'+active.id));
      throw new Error('Local changes retained.');
    }
    if(action==='retry')return save();
  });
});
run(home);
