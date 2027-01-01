import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {handler} from '../mvp/server.mjs';
import {service} from '../mvp/service.mjs';
import {database} from '../mvp/database.mjs';

const db=await database(':memory:');
const api=service(db);
async function staff(role){
 const email=role+'@example.org';
 const {session}=await api('POST','/register',{email,password:'Practice-test-4321'},undefined,'fixture');
 db.run('UPDATE users SET role=? WHERE email=?',role,email);
 return async(path,body)=>(await api('POST',path,body,session)).data;
}
const admin=await staff('admin'),reviewer=await staff('reviewer');
const q=await admin('/bank',{question:{subject:'Math',topic:'Addition',prompt:'2 + 2?',options:['3','4','5','6'],correct:1,explanation:'Two pairs make four.',source:'Fixture'}});
await admin('/bank/'+q.id,{action:'submit',revision:1});
await reviewer('/bank/'+q.id,{action:'approve',revision:2,reviewAnswer:1,rights:'Original test fixture'});
for(const title of ['Alpha','Beta'])await admin('/mocks',{action:'save',title,marks:1,penalty:0,minutes:5,ids:[q.id]});
const pilot=await admin('/exams',{action:'save',name:'Pilot exam',subjects:[{name:'Math',topics:['Addition','Division']}]});
await admin('/bank',{question:{subject:'Math',topic:'Addition',prompt:'2 + 2?',options:['3','4','5','6'],correct:1,explanation:'Check source.',source:'Second copy'}});
const lessonTest=await admin('/mocks',{action:'save',title:'Pilot lesson',examId:pilot.id,examRevision:1,marks:1,penalty:0,minutes:5,ids:[q.id]});
await admin('/mocks/'+lessonTest.id,{action:'publish',revision:1});
const series=await admin('/courses',{action:'save',title:'Pilot course',units:[{mock:lessonTest.id+':2',lesson:'Read these notes.'}]});
await admin('/courses',{id:series.id,version:1,action:'publish'});
const ids=[];
for(let i=1;i<=120;i++){
 const item=await admin('/bank',{question:{subject:'Section '+Math.ceil(i/30),topic:'Addition',difficulty:['easy','medium','hard','unrated'][(i-1)%4],prompt:i+' + 1?',options:[i,i+1,i+2,i+3].map(String),correct:1,explanation:'Add one.',source:'Synthetic'}});
 await admin('/bank/'+item.id,{action:'submit',revision:1});
 await reviewer('/bank/'+item.id,{action:'approve',revision:2,reviewAnswer:1,rights:'Original test fixture'});
 ids.push(item.id);
}
const full=await admin('/mocks',{action:'save',title:'Full simulation',fullLength:true,marks:1,penalty:0.25,minutes:120,ids});
if(!full.fullLength)throw Error('Full-length setting missing');
await admin('/mocks/'+full.id,{action:'publish',revision:1});
// Each virtual device has its own service limits and shares the fixture database.
let serve=handler(api);
const server=createServer((req,res)=>serve(req,res)).listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'prep-'));
try{
 if(process.argv.includes('--recovery')){
   await runBrowser('stage');
   await runBrowser('recover');
   await runBrowser('stageConflict');
   await runBrowser('recoverConflict');
 }else if(process.argv.includes('--access'))await runBrowser('access');
 else await runBrowser(process.argv.includes('--tabs')?'tabs':undefined);
}finally{
 server.close();
 await rm(profile,{recursive:true,force:true,maxRetries:6});
}

async function runBrowser(mode){
const browser=spawn(process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 ['--headless','--no-first-run','--user-data-dir='+(mode?.endsWith('Conflict')?join(profile,'conflict-profile'):profile),'--remote-debugging-port=0','about:blank'],
 {stdio:['ignore','ignore','pipe']});
const closed=once(browser,'exit');
let ws;
try {
 const port=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Browser startup timed out')),30000);
   let output='';
   browser.once('exit',(code,signal)=>{
     clearTimeout(timer);
     reject(Error('Browser exited during startup: '+(signal??code)));
   });
   browser.on('error',reject);
   browser.stderr.on('data',data=>{
     output=(output+data).slice(-8192);
     const match=output.match(/DevTools listening on ws:\/\/127.0.0.1:(\d+)/);
     if(match){clearTimeout(timer);resolve(match[1]);}
   });
 });
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await once(ws,'open');
 let id=0;
 const pending=new Map(),errors=[];
 ws.onmessage=({data})=>{
   const msg=JSON.parse(data);
   pending.get(msg.id)?.(msg);
   if(msg.method==='Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog',{accept:true},msg.sessionId);
   if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description);
 };
 function send(method,params={},sessionId){
   return new Promise((resolve,reject)=>{
     const key=++id;
     const timer=setTimeout(()=>reject(Error(method)),60000);
     pending.set(key,msg=>{
       clearTimeout(timer); pending.delete(key);
       msg.error?reject(Error(msg.error.message)):resolve(msg.result);
     });
     ws.send(JSON.stringify({id:key,method,params,sessionId}));
   });
 }
 await send('Page.enable');
 await send('Runtime.enable');
 if(mode==='access'){
   await accessJourney(send,'http://127.0.0.1:'+server.address().port);
   if(errors.length)throw Error(errors.join('\n'));
   return;
 }
 if(mode==='tabs'){
   await twoTabs(send,'http://127.0.0.1:'+server.address().port);
   if(errors.length)throw Error(errors.join('\n'));
   return;
 }
 if(mode){
   await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});
   await new Promise(r=>setTimeout(r,500));
   const result=await send('Runtime.evaluate',{expression:'('+restartJourney+')('+JSON.stringify(mode)+').catch(e=>e.stack)',awaitPromise:true,returnByValue:true});
   if(result.exceptionDetails||result.result.value!==true)throw Error(result.result.description||result.result.value||'Restart failed');
   console.log('Browser recovery:',mode);
   return;
 }
 for(const [width,height] of [[1366,768],[320,640],[390,844],[768,1024],[844,390],[1024,768]]){
   serve=handler(service(db));
   await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<1000,deviceScaleFactor:1});
   await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});
   await new Promise(r=>setTimeout(r,350));
   const result=await send('Runtime.evaluate',{expression:'('+journey+')().catch(e=>[e.message,e.stack])',awaitPromise:true,returnByValue:true});
   if(result.exceptionDetails)throw Error(result.result.description);
   console.log(width,result.result.value);
   errors.push(...result.result.value);
   if(errors.length)break;
 }
 if(errors.length)throw Error(errors.join('\n'));
} finally {
 if(mode?.startsWith('stage'))browser.kill();
 else if(ws?.readyState===1)ws.send(JSON.stringify({id:999,method:'Browser.close'}));
 else browser.kill();
 await closed;
}
}

async function twoTabs(send,url){
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
 await send('Page.enable',{},sessionId);
 await send('Runtime.enable',{},sessionId);
 async function step(tab,action,data){
   const expression='('+tabAction+')('+JSON.stringify(action)+','+JSON.stringify(data)+').catch(e=>({error:e.stack}))';
   const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},tab);
   if(exceptionDetails||result.value?.error)throw Error(action+' '+(result.value?.error||result.description));
   return result.value;
 }
 async function navigate(tab){
   await send('Page.navigate',{url},tab);
   await new Promise(r=>setTimeout(r,400));
 }
 await navigate();
 const id=await step(undefined,'setup');
 await Promise.all([navigate(),navigate(sessionId)]);
 const tabs=[undefined,sessionId];
 await Promise.all(tabs.map(tab=>step(tab,'open',id)));
 await step(undefined,'answer',1);
 await step(sessionId,'combine');
 await step(sessionId,'answer',0);
 const latest=await step(undefined,'read',id);
 if(latest.responses[latest.questions[0].id]!==1||latest.responses[latest.questions[1].id]!==0||latest.result||latest.questions.some(q=>'correct' in q||'explanation' in q))
   throw Error('Merge lost a response or exposed results');
 const data={id,seq:latest.seq};
 // Hold the first HTTP request until the second arrives, even on fast local SQLite.
 const original=serve,waiting=[];
 const timeout=setTimeout(()=>{
   for(const [,res] of waiting)res.writeHead(504).end();
 },8000);
 serve=(req,res)=>{
   if(req.method!=='POST'||req.url!=='/api/attempts/'+id+'/submit')return original(req,res);
   waiting.push([req,res]);
   if(waiting.length===2){
     clearTimeout(timeout);
     for(const pair of waiting)original(...pair);
   }
 };
 let results;
 try{
   results=await Promise.all(tabs.map(tab=>step(tab,'submit',data)));
   if(waiting.length!==2)throw Error('Expected simultaneous submission requests');
 }finally{
   clearTimeout(timeout);
   serve=original;
 }
 const saved=await step(undefined,'read',id);
 if(results.some(r=>r.seq!==latest.seq+1||r.submittedAt!==saved.submittedAt||
    JSON.stringify(r.result)!==JSON.stringify(saved.result))||saved.seq!==latest.seq+1||
    saved.result.score!==0.75||saved.result.correct!==1||saved.result.incorrect!==1||
    saved.result.unanswered!==latest.questions.length-2)throw Error('Inconsistent duplicate submission');
 console.log('Two tabs: merge, duplicate submission and score passed');
}

async function tabAction(action,data){
 async function request(path,body){
   const response=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!response.ok)throw Error(path+' '+response.status);
   return response.json();
 }
 async function wait(selector){
   for(let i=0;i<100;i++){
     const element=document.querySelector(selector);
     if(element&&!document.querySelector('nav').inert)return element;
     await new Promise(r=>setTimeout(r,60));
   }
   throw Error(selector+' '+document.body.innerText.slice(0,240));
 }
 if(action==='setup'){
   await request('register',{email:'tabs@example.org',password:'Practice-test-4321'});
   const urgent=await request('attempts',{testId:'section-0'});
   await request('attempts',{testId:'demo-mock'});
   return urgent.id;
 }
 if(action==='read')return request('attempts/'+data);
 if(action==='submit')return request('attempts/'+data.id+'/submit',{seq:data.seq});
 if(action==='open'){
   const resume=await wait('.resume-priority [data-do=open]');
   if(resume.dataset.id!==data)throw Error('Earlier deadline was not prioritised');
   resume.click();
   await wait('.question');
   return;
 }
 if(action==='combine'){
   (await wait('[data-do=jump][data-id="1"]')).click();
   (await wait('[data-do=merge]')).click();
 }else (await wait('[data-do=answer][data-id="'+data+'"]')).click();
 const status=await wait('.save-status');
 if(!status.textContent.includes('Last saved'))throw Error(status.textContent);
}

async function restartJourney(mode){
 const conflict=mode.endsWith('Conflict');
 const credentials={email:conflict?'conflict@example.org':'recovery@example.org',password:'Practice-test-4321'};
 async function request(path,body){
   const response=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!response.ok)throw Error(path+' '+response.status);
   return response.json();
 }
 async function until(check){
   for(let i=0;i<150;i++){
     if(await check())return;
     await new Promise(r=>setTimeout(r,50));
   }
   throw Error('Recovery timed out: '+document.body.innerText.slice(0,300));
 }
 if(mode.startsWith('stage')){
   await request('register',credentials);
   const a=await request('attempts',{testId:'demo-mock'});
   const {accountId}=await request('dashboard');
   const {recoveryQueue,edits}=await import('/offline.mjs');
   const queue=await recoveryQueue(accountId);
   if(await queue.stage({...a,responses:{q1:1},review:['q1'],index:1},undefined,edits(a))!=='device')
     throw Error('Device storage unavailable');
   if(conflict){
     const res=await fetch('/api/attempts/'+a.id,{method:'PUT',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({...edits(a),responses:{q1:0,q2:2}})});
     if(!res.ok)throw Error('Concurrent edit failed');
   }
   sessionStorage.clear();
   await request('logout',{});
 }else{
   await until(()=>document.querySelector('form[data-mode=login]'));
   const form=document.querySelector('form[data-mode=login]');
   form.elements.email.value=credentials.email;
   form.elements.password.value=credentials.password;
   form.requestSubmit();
   if(conflict){
     await until(()=>document.querySelector('[data-do=merge]')&&!document.querySelector('nav').inert);
     document.querySelector('[data-do=merge]').click();
   }
   await until(()=>document.querySelector('.save-status')?.textContent.includes('Last saved'));
   const {history,accountId}=await request('dashboard');
   const saved=await request('attempts/'+history[0].id);
   if(saved.seq!==(conflict?2:1)||(conflict&&saved.responses.q2!==2)||saved.responses.q1!==1||saved.review[0]!=='q1'||saved.index!==1)
     throw Error('Incorrect recovered state');
   const {recoveryQueue}=await import('/offline.mjs');
   const queue=await recoveryQueue(accountId);
   if(queue.load(saved.id))throw Error('Acknowledged draft remains');
   queue.close();
 }
 return true;
}

async function journey(){
 const issues=[];
 if(innerWidth===1366){
   const {recoveryQueue}=await import('/offline.mjs');
   const restricted=()=>{throw Error('Tab storage disabled');};
   const open=owner=>recoveryQueue(owner,restricted);
   const first=await open('alice');
   const draft={id:'example',seq:2,index:1,responses:{q1:0},review:['q1']};
   if(await first.stage(draft,{...draft,review:[]})!=='device')throw Error('IndexedDB unavailable');
   first.close();
   const second=await open('bob');
   if(second.load(draft.id))throw Error('Cross-account draft');
   await second.stage({...draft,index:0});
   const restored=await open('alice');
   const local=restored.load(draft.id);
   if(local?.responses.q1!==0||local.review[0]!=='q1'||local.inFlight.index!==1)throw Error('Draft missing after reopen');
   await restored.stage({...draft,id:'another'});
   await restored.clear(draft.id,true);
   restored.close();
   const check=await open('alice');
   if(check.load(draft.id)||!check.load('another'))throw Error('Incorrect submission cleanup');
   await check.logout();
   const clean=await open('alice');
   if(clean.load('another'))throw Error('Logout retained drafts');
   clean.close();
   second.close();
   const other=await open('bob');
   if(other.load(draft.id)?.index!==0)throw Error('Logout removed other account');
   await other.logout();
 }
 async function find(selector){
   if(selector.startsWith('.num')||selector.startsWith('.palette'))await openGrid();
   for(let i=0;i<100;i++){
     const el=document.querySelector(selector);
     const more=el?.closest('details.more-shortcuts:not([open])');
     if(more&&el.tagName!=='SUMMARY'){await click('.more-shortcuts summary');continue;}
     if(el&&!el.closest("[inert]")&&!el.disabled&&el.getClientRects().length)return el;
     await new Promise(r=>setTimeout(r,40));
   }
   throw Error(selector+' '+document.body.innerText.slice(0,250));
 }
 async function click(selector){
   const el=await find(selector);
   el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
   const box=el.getBoundingClientRect();
   const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   if(!el.contains(hit))issues.push(selector+' covered by '+hit?.className);
   el.focus({preventScroll:true});
   el.click();
 }
 async function openGrid(){
   await find('.question');
   const sheet=document.querySelector('#questions[popover]');
   if(sheet&&!sheet.matches(':popover-open'))await click('.exam-grid>.sheet-trigger');
 }
 async function act(name){
   if(name==='submit')await openGrid();
   else if(document.querySelector('#questions:popover-open'))await click('#questions .sheet-trigger');
   await click((name==='submit'?'#questions ':'')+'[data-do="'+name+'"]');
   if(name==='submit')await click('#finish[open] [data-finish=submit]');
 }
 async function check(selector){
   await find(selector);
   const theme=document.documentElement.dataset.theme;
   await click('#theme');
   if(theme===document.documentElement.dataset.theme)throw Error('Theme switch failed');
   if(document.documentElement.scrollWidth>innerWidth)issues.push(selector+' alternate theme overflow '+document.documentElement.scrollWidth);
   await click('#theme');
   if(document.documentElement.scrollWidth>innerWidth)
     issues.push(selector+' overflow '+document.documentElement.scrollWidth);
 }
 await check('[data-do=auth]');
 await click('#theme');
 await act('auth');
 const email='student'+innerWidth+'@example.com';
 async function auth(address=email){
   (await find('[name=email]')).value=address;
   (await find('[name=password]')).value='Practice-test-4321';
   await click('[type=submit]');
 }
 const originalFetch=window.fetch;
 if(innerWidth===320)window.fetch=(url,options)=>url==='/api/progress/today'
   ?Promise.resolve(new Response('',{status:503})):originalFetch(url,options);
 await auth();
 await check('.workspace');
 if(innerWidth===320){
   await check('.testcard');
   await find('.today-panel button:not([data-do])');
   window.fetch=originalFetch;
   await click('.today-panel button:not([data-do])');
 }
 await check('.today-metrics progress[max="10"]');
 await find('.today-next [data-do=drill][data-id=daily]');
 if(innerWidth===320||innerWidth===390){
   const row='.filter-row[aria-label="Filter by exam"]';
   await click(row+' [data-value="sample"]');
   const shown=[...document.querySelectorAll('.testcard:not([hidden])')];
   if(!shown.length||shown.some(card=>card.dataset.exam!=='sample'))throw Error('Sample filter failed');
   await click(row+' [data-value=""]');
   if(document.querySelector('.testcard[hidden]'))throw Error('All tests filter failed');
 }
 if(innerWidth===390||innerWidth===1366){
   const card=Array.from(document.querySelectorAll('.testcard')).find(c=>c.querySelector('h3').textContent==='Full simulation');
   await click('[data-do=start][data-id="'+card.querySelector('[data-do=start]').dataset.id+'"]');
   await check('.palette button:nth-child(120)');
   await act('mark');
   await find('.num.review');
   function filter(id,value){
     const select=document.querySelector(id);
     select.value=value;
     select.dispatchEvent(new Event('change'));
   }
   if(innerWidth===390){
     await click('.filter-row button[data-value="3"]');
     await find('.filter-row button[data-value="3"][aria-pressed=true]');
   }else filter('#jump-subject','3');
   if(document.querySelectorAll('.num:not([hidden])').length!==30)throw Error('Subject filter');
   await click('.palette button:nth-child(120)');
   await find('.question[aria-label^="Question 120 of"]');
   async function rapidChange(last){
     await find('nav:not([inert]) button');
     const original=window.fetch;
     let release;
     const gate=new Promise(resolve=>release=resolve);
     let blocked=false;
     window.fetch=async(url,options)=>{
       if(options?.method==='PUT'){
         blocked=true;
         await gate;
       }
       return original(url,options);
     };
     try{
       await click('.option[data-id="0"]');
       if(!blocked)throw Error('Expected a pending save');
       await click(last);
       if((document.querySelector('.option.selected')?.dataset.id??null)!==(last.includes('clear')?null:'1'))
         throw Error('Latest edit missing during save');
     }finally{
       release();
       window.fetch=original;
     }
   }
   await rapidChange('.option[data-id="1"]');
   await find('.option.selected[data-id="1"]');
   await find('.option.selected');
   await openGrid(); filter('#jump-subject','');
   filter('#jump-status','flag');
   await click('.num.review');
   await find('.question[aria-label^="Question 1 of"]');
   await rapidChange('[data-do=clear]');
   await act('home');
   await check('.workspace');
   const nextStep=await find('.today-next');
   if(!nextStep.textContent.includes('Full simulation'))throw Error('Resume priority missing');
   const summary=await find('.resume-priority');
   if(!summary.textContent.includes('Full simulation')||!summary.textContent.includes('Question 1 of 120')||
      !summary.textContent.includes('IST')||summary.querySelector('progress').max!==120||summary.querySelector('progress').value!==1)
     throw Error('Missing saved exam details');
   const resume=await find('.today-next [data-do=open]');
   if(resume.dataset.id!==summary.querySelector('button').dataset.id)throw Error('Inconsistent resume target');
   await click(innerWidth===390?'.today-next [data-do=open]':'.resume-priority [data-do=open]');
   await find('.question[aria-label^="Question 1 of"]');
   if(document.querySelector('.option.selected'))throw Error('Clear lost on resume');
   await openGrid();
   filter('#jump-status','');
   await click('.palette button:nth-child(120)');
   await find('.option.selected[data-id="1"]');
   await click('.palette button:first-child');
   await find('.question[aria-label^="Question 1 of"]');
   await act('answer');
   await find('.option.selected');
   await openGrid();
   await click('#questions [data-do=submit]');
   const counts=await find('#finish[open] #finish-summary');
   if([...counts.querySelectorAll('b')].map(b=>b.textContent).join(',')!=='2,118,1'||
      !counts.textContent.includes('(0 unanswered)')||!document.querySelector('.finish-clock').textContent)
     throw Error('Incorrect submission summary');
   await click('[data-finish=blank]');
   await find('.question[aria-label^="Question 2 of"]');
   await openGrid();
   await click('#questions [data-do=submit]');
   await click('[data-finish=flag]');
   await find('.question[aria-label^="Question 1 of"] .option.selected');
   await act('submit');
   await check('.section-results article:nth-child(4)');
   await check('.difficulty-results [data-level=hard]');
   if(document.querySelectorAll('.difficulty-results article').length!==4||
      !document.querySelector('[data-level=easy]').textContent.includes('-0.25 marks')||
      !document.querySelector('[data-level=unrated]').textContent.includes('1.00 marks'))throw Error('Difficulty scoring');
   if(document.querySelector('.score-math').textContent!=='Earned 1 − penalty 0.25 = 0.75 marks')throw Error('Penalty breakdown');
   if(document.querySelectorAll('.review-card').length!==120||document.querySelector('.score').textContent.trim()!=='0.75 / 120')throw Error('Full mock result');
   await act('home');
   await check('.workspace');
 }
 await find('.testcard');
 const sample=Array.from(document.querySelectorAll('.testcard')).find(card=>card.querySelector('.tag').textContent==='Sample');
 await click('[data-do=start][data-id="'+sample.querySelector('[data-do=start]').dataset.id+'"]');
 await check('.question');
 await act('answer');
 await find('.option.selected');
 await find('.option[aria-pressed=true]');
 await act('clear');
 await find('.question progress[value="0"]');
 await openGrid();
 await click('#questions [data-do=submit]');
 const cancel=await find('#finish[open] [data-finish=cancel]');
 if(document.activeElement!==cancel||!document.querySelector('[data-finish=flag]').hidden)
   throw Error('Expected safe initial focus and no flagged shortcut');
 await click('[data-finish=cancel]');
 await find('.question progress[value="0"]');
 await act('answer');
 await act('mark');
 await find('.num.review');
 await click('.palette button:nth-child(2)');
 await find('.question[aria-label^="Question 2 of"]');
 if(document.querySelector('.question').getBoundingClientRect().top<0)throw Error('Question above viewport');
 await find('.palette button:nth-child(2).current');
 await find('.palette [aria-current=step][data-id="1"]');
 await act('home');
 await check('.workspace');
 await act('open');
 await find('.num.review.answered');
 await click('.palette button:first-child');
 await find('.option.selected');
 await act('submit');
 await check('.review-card');
 await act('ranking');
 await check('#ranking p');
 if([1366,320,390,768].includes(innerWidth)){
   await find('#ranking .rank-pending');
   if(document.querySelector('#ranking table'))throw Error('Premature ranking');
 }else{
   await check('#ranking .my-rank');
   if(document.querySelectorAll('#ranking .my-rank').length!==1)throw Error('Personal ranking');
 }
 await act('bookmark');
 await find('[data-do=bookmark][aria-pressed=true]');
 await act('report');
 await check('[name=reason]');
 const kind=await find('[name=kind]');
 kind.value='wording';
 kind.dispatchEvent(new Event('change'));
 (await find('[name=reason]')).value='Please clarify the wording of this sample question.';
 await click('.bank form .actions button');
 await check('.bank article');
 await act('home');
 await find('.today-focus [data-id=focus]');
 await act('progress');
 await check('.overview');
 await check('.subject-week');
 await click('[data-tab=missed]');
 const subjects=await find('#mistake-subject');
 subjects.selectedIndex=1;
 subjects.dispatchEvent(new Event('change'));
 const visible=[...document.querySelectorAll('article[data-index]:not([hidden])')];
 if(!visible.length||visible.some(card=>card.querySelector('.tag').textContent!==subjects.value))throw Error('Notebook filter');
 await click('[data-tab=progress]');
 await click('[data-id=focus]');
 await check('.question');
 if(!document.querySelector('.exam-top').textContent.includes('Topic practice'))throw Error('Focus drill missing');
 await act('submit');
 await check('.result-top');
 await act('home');
 await act('study');
 await check('.study');
 await check('.weekly-plan .plan-day:nth-of-type(7)');
 const suggestion=await find('#suggest-goal');
 await click('#suggest-goal');
 if(document.querySelector('#daily-goal input').value!==suggestion.dataset.target)throw Error('Goal suggestion');
 (await find('#daily-goal input')).value='15';
 await click('#daily-goal button');
 await find('.weekly-plan');
 if(!document.querySelector('.study .section-head').textContent.includes('/ 15'))throw Error('Daily target not updated');
 await act('home');
 await check('.today-metrics progress[max="15"]');
 for(const [action,target] of [['saved','[data-saved]'],['events','.events'],['reports','.bank'],['profile','.account']]){
   await act('home');
   await find('.workspace');
   await act(action);
   await check(target);
   if(action==='saved'){
     const filter=await find('#bookmark-subject');
     filter.selectedIndex=1;
     filter.dispatchEvent(new Event('change'));
     await find('[data-saved]:not([hidden])');
   }
 }
 await act('home');
 await act('notifications');
 await check('.inbox');
 await click('[data-read=all]');
 await find('.inbox [role=status]');
 if(document.querySelector('.inbox [role=status]').textContent!=='0 unread')throw Error('Unread count');
 await act('home');
 await act('support');
 await check('.access form');
 (await find('.access [name=title]')).value='Practice support';
 (await find('.access textarea')).value='Need help with my test';
 await click('.access [type=submit]');
 await check('[data-ticket]');
 await act('home');
 await act('billing');
 await check('.billing');
 await click('#price [type=submit]');
 await check('.quote strong');
 if(document.querySelector('[data-bill=create]'))throw Error('Unexpected sandbox credentials');
 await act('home');
 await act('courses');
 await check('.courses');
 await click('[data-course=join]');
 await check('.lesson');
 await click('[data-course=leave]');
 await find('[data-course=join]');
 await act('home');
 await act('beta');
 await check('#join-beta');
 await click('#join-beta');
 await check('.beta form');
 (await find('.beta [name=interest]')).value='yes';
 await click('.beta [type=submit]');
 await find('#leave-beta');
 if(document.querySelector('.beta [role=status]').textContent!=='Feedback saved.')throw Error('Feedback not saved');
 await click('#leave-beta');
 await find('#join-beta');
 await act('home');
 await act('profile');
 await find('.account');
 await act('logout-all');
 await auth();
 await click('.recent summary');
 await act('open');
 await check('.review-card');
 await find('[data-do=bookmark][aria-pressed=true]');
 await act('home');
 await act('practice');
 await check('section.practice');
 await click('[data-do=drill][data-id=daily]');
 await check('.question');
 await act('answer');
 await find('.option.selected');
 await act('submit');
 await check('.result-top');
 await act('logout');
 await find('[data-mode=login]');
 if(innerWidth===320){
   await auth('admin@example.org');
   await act('billing');
   await check('#coupon-form');
   (await find('#coupon-form [name=code]')).value='PILOT20';
   await click('#coupon-form [type=submit]');
   await check('[data-bill=disable]');
   await click('[data-bill=disable]');
   await find('#coupon-form');
   if(!document.querySelector('.billing').textContent.includes('Disabled'))throw Error('Coupon still enabled');
   await act('home');
   await act('courses');
   await click('[data-course=new]');
   await check('.courses form');
   (await find('.courses [name=title]')).value='Browser draft';
   (await find('.units select')).selectedIndex=1;
   await click('.courses [type=submit]');
   await check('[data-course=edit]');
   await act('home');
   await act('notifications');
   await check('.inbox form');
   (await find('.inbox [name=title]')).value='Test announcement';
   (await find('.inbox textarea')).value='Exam update';
   await click('.inbox [type=submit]');
   await check('[data-withdraw]');
   await click('[data-withdraw]');
   await find('.inbox form');
   await act('home');
   await act('invitations');
   await click('[data-access=issue]');
   await check('.access code');
   await click('[data-revoke]');
   await find('[data-access=issue]');
   await act('home');
   await act('support');
   await check('[data-ticket]');
   (await find('[data-ticket] textarea')).value='Try reopening the test';
   await click('[data-ticket] [type=submit]');
   await find('[data-ticket] p:nth-of-type(2)');
   await act('home');
   await act('stats');
   await check('.admin');
   await click('.admin-tabs [data-panel=content]');
   await click('.readiness summary');
   await check('.readiness table');
   if(!document.querySelector('.readiness').textContent.includes('Missing'))throw Error('Missing syllabus gap');
   await click('.duplicates summary');
   await check('.duplicates table');
   await click('.admin-tabs [data-panel=beta]');
   await check('.admin-tabs [data-panel=beta][aria-pressed=true]');
   await click('.admin-tabs [data-panel=overview]');
   await click('.admin-body [data-do=bank]');
   await check('#search-bank');
   const search=await find('#search-bank');
   search.value='math fixture';
   search.dispatchEvent(new Event('input'));
   await find('[data-item]');
   async function chooseQueue(mode){
     if(innerWidth<=1020)await click('.filter-row[aria-label=Queue] button[data-value="'+mode+'"]');
     else{
       const queue=await find('#queue');
       queue.value=mode;
       queue.dispatchEvent(new Event('change',{bubbles:true}));
     }
     await click('[data-bank=page]');
     await find('[data-pick]:checked');
   }
   search.value='second copy';
   await chooseQueue('submit');
   await click('[data-bank=apply]');
   await find('#decision:not(:empty)');
   if(!document.querySelector('#decision').textContent.includes('1 updated'))throw Error('Bulk submission failed');
   await act('stats');
   await click('.admin-body [data-do=mocks]');
   await click('[data-mock=new]');
   await click('#constable');
   await find('#pattern-counts');
   if(!document.querySelector('#fill-pattern').disabled||document.querySelector('[name=minutes]').value!=='120')throw Error('Constable readiness');
   await click('#constable');
   const quota=await find('.quota-grid input');
   quota.value='300';
   quota.dispatchEvent(new Event('input',{bubbles:true}));
   if(!document.querySelector('#plan-status').textContent.includes('needs')||
      !document.querySelector('#generate').disabled)throw Error('Missing live quota warning');
   await click('[data-mock=cancel]');
   await check('[data-select]');
   await click('[data-select]');
   await click('[data-select]:not(:checked)');
   await click('[data-mock=batch]');
   await find('[data-mock=unpublish]');
   if(!document.querySelector('#batch-result').textContent.includes('2 published'))throw Error('Batch result missing');
   await act('logout');
   await find('[data-mode=login]');
   await auth('reviewer@example.org');
   await act('bank');
   await check(innerWidth<=1020?'.filter-row[aria-label=Queue]':'#queue');
   await chooseQueue('approve');
   (await find('[data-answer]')).value='1';
   await click('[data-bank=apply]');
   if(!document.querySelector('#decision').textContent.includes('Complete'))throw Error('Missing rights accepted');
   (await find('#batch-label textarea')).value='Original test fixture';
   await click('[data-bank=apply]');
   await find('#decision:not(:empty)');
   if(!document.querySelector('#decision').textContent.includes('1 updated'))throw Error('Bulk approval failed');
   await act('logout');
   await find('[data-mode=login]');
 }
 await auth('admin@example.org');
 await check('.workspace');
 await act('stats');
 for(const panel of ['users','performance','content','beta','overview']){
   await click('.admin-tabs [data-panel='+panel+']');
   await check('.admin-tabs [data-panel='+panel+'][aria-pressed=true]');
   if(panel==='users'){
     const input=await find('.admin-tools input');
     input.value=email;
     input.dispatchEvent(new Event('input'));
     await check('.user-list [data-user]');
     if(document.querySelectorAll('.user-list [data-user]').length!==1)throw Error('User filter');
   }
   if(panel==='performance')await check('.admin-body table');
 }
 await act('home');
 await act('exams');
 await click('[data-exam-action=new]');
 await check('.subject-editor');
 await click('[data-exam-action=add]');
 await click('.subject-editor:last-child [data-exam-action=remove]');
 (await find('[name=examName]')).value='Audit '+innerWidth;
 (await find('[name=subject]')).value='Math';
 (await find('[name=topics]')).value='Addition';
 await click('.bank form [type=submit]');
 await check('[data-exam-action=edit]');
 const examCard=[...document.querySelectorAll('.bank article')].find(el=>el.querySelector('h2').textContent==='Audit '+innerWidth);
 if(!examCard)throw Error('Exam not saved');
 const examSelector='article[data-id="'+examCard.dataset.id+'"] ';
 await click(examSelector+'[data-exam-action=archive]');
 await click(examSelector+'[data-exam-action=restore]');
 await check(examSelector+'[data-exam-action=edit]');
 await act('home');
 await act('bank');
 await check(innerWidth<=1020?'.filter-row[aria-label=Queue]':'#queue');
 await click('[data-bank=new]');
 await check('[name=prompt]');
 await click('[data-bank=cancel]');
 await click('[data-bank=import]');
 await check('.bank [type=file]');
 const file=await find('.bank [type=file]');
 const files=new DataTransfer();
 files.items.add(new File(['subject,topic,prompt,option_a,option_b,option_c,option_d,correct,explanation,source\nMath,Addition,Add zero to '+innerWidth+'.,'+innerWidth+',1,2,3,A,Zero leaves the number unchanged.,Original audit'], 'audit.csv',{type:'text/csv'}));
 file.files=files.files;
 file.dispatchEvent(new Event('change'));
 await click('#preview');
 await check('#report article');
 await click('#report button');
 await find('#report button');
 if(!document.querySelector('#report').textContent.includes('1 draft saved'))throw Error('CSV save');
 await click('#report button');
 await click('[data-bank=history]');
 await check('.history details');
 await act('home');
 await act('mocks');
 await check('[data-mock=new]');
 await click('[data-mock=new]');
 await check('.quota-grid');
 await click('#constable');
 await check('#pattern-counts');
 await click('[data-mock=cancel]');
 await act('home');
 await act('queue');
 await check('.bank article');
 await act('home');
 await act('events');
 await check('.events .card');
 await act('logout');
 await check('[data-mode=login]');
 return issues;
}

async function accessJourney(send,url){
 async function evaluate(expression){
   const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
   if(exceptionDetails)throw Error(result.description);
   return result.value;
 }
 async function wait(condition){
   for(let i=0;i<80;i++){
     if(await evaluate(condition))return;
     await new Promise(r=>setTimeout(r,75));
   }
   throw Error(condition+' failed. Focus '+await evaluate('document.activeElement.outerHTML.slice(0,120)'));
 }
 async function key(key,code){
   for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,text:code===13&&type==='keyDown'?String.fromCharCode(13):undefined,windowsVirtualKeyCode:code});
 }
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:640,mobile:true,deviceScaleFactor:1});
 await send('Page.navigate',{url});
 await wait("!!document.querySelector('form[data-mode=login]')");
 await key('Tab',9);
 await wait("document.activeElement.matches('.skip-main')");
 await key('Enter',13);
 await wait("document.activeElement.id==='view'");
 await evaluate('('+tabAction+')("setup")');
 await send('Page.reload');
 await new Promise(r=>setTimeout(r,400));
 await wait("!!document.querySelector('.resume-priority button')");
 await evaluate(`document.documentElement.style.fontSize='200%';
   const original=window.fetch;
   window.fetch=async(...args)=>{
     if(args[0].startsWith('/api/attempts/')&&!args[1].body)await new Promise(r=>setTimeout(r,1500));
     return original(...args);
   };
   document.querySelector('.resume-priority button').focus();true`);
 await key('Enter',13);
 await wait("!!document.querySelector('#request-status').textContent");
 await wait("document.activeElement.matches('.question')&&!document.querySelector('#request-status').textContent");
 await key('Tab',9);
 await wait("document.activeElement.matches('.option')");
 await key('Enter',13);
 await wait("document.activeElement.matches('.option.selected')&&!document.querySelector('nav').inert");
 await evaluate("document.querySelector('.exam-grid>.sheet-trigger').focus()");
 await key('Enter',13);
 await wait("document.activeElement.matches('#questions .sheet-trigger')");
 await key('Escape',27);
 await wait("document.activeElement.matches('.exam-grid>.sheet-trigger')&&!document.querySelector('#questions:popover-open')");
 await key('Enter',13);
 await wait("!!document.querySelector('#questions:popover-open')");
 await evaluate("document.querySelector('#questions [data-do=submit]').focus()");
 await key('Enter',13);
 await wait("document.activeElement.matches('[data-finish=cancel]')");
 await wait("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#finish').scrollWidth<=document.querySelector('#finish').clientWidth");
 await key('Escape',27);
 await wait("document.activeElement.matches('.exam-grid>.sheet-trigger')&&!document.querySelector('#finish').open");
 console.log('Keyboard, slow resume and 200% root text passed');
}
