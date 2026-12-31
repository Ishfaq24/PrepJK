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
await reviewer('/bank/'+q.id,{action:'approve',revision:2,rights:'Original test fixture'});
for(const title of ['Alpha','Beta'])await admin('/mocks',{action:'save',title,marks:1,penalty:0,minutes:5,ids:[q.id]});
const pilot=await admin('/exams',{action:'save',name:'Pilot exam',subjects:[{name:'Math',topics:['Addition','Division']}]});
await admin('/bank',{question:{subject:'Math',topic:'Addition',prompt:'2 + 2?',options:['3','4','5','6'],correct:1,explanation:'Check source.',source:'Second copy'}});
const lessonTest=await admin('/mocks',{action:'save',title:'Pilot lesson',examId:pilot.id,examRevision:1,marks:1,penalty:0,minutes:5,ids:[q.id]});
await admin('/mocks/'+lessonTest.id,{action:'publish',revision:1});
const series=await admin('/courses',{action:'save',title:'Pilot course',units:[{mock:lessonTest.id+':2',lesson:'Read these notes.'}]});
await admin('/courses',{id:series.id,version:1,action:'publish'});
const ids=[];
for(let i=1;i<=120;i++){
 const item=await admin('/bank',{question:{subject:'Section '+Math.ceil(i/30),topic:'Addition',prompt:i+' + 1?',options:[i,i+1,i+2,i+3].map(String),correct:1,explanation:'Add one.',source:'Synthetic'}});
 await admin('/bank/'+item.id,{action:'submit',revision:1});
 await reviewer('/bank/'+item.id,{action:'approve',revision:2,rights:'Original test fixture'});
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
const browser=spawn(process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 ['--headless','--no-first-run','--user-data-dir='+profile,'--remote-debugging-port=0','about:blank'],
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
   if(msg.method==='Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog',{accept:true});
   if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description);
 };
 function send(method,params={}){
   return new Promise((resolve,reject)=>{
     const key=++id;
     const timer=setTimeout(()=>reject(Error(method)),60000);
     pending.set(key,msg=>{
       clearTimeout(timer); pending.delete(key);
       msg.error?reject(Error(msg.error.message)):resolve(msg.result);
     });
     ws.send(JSON.stringify({id:key,method,params}));
   });
 }
 await send('Page.enable');
 await send('Runtime.enable');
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
 if(ws?.readyState===1)ws.send(JSON.stringify({id:999,method:'Browser.close'}));
 else browser.kill();
 server.close();
 await closed;
 await rm(profile,{recursive:true,force:true,maxRetries:6});
}

async function journey(){
 const issues=[];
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
   if(name==='submit')await click('#finish[open] .btn:last-child');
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
   await act('open');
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
   await act('submit');
   await check('.section-results article:nth-child(4)');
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
 if(innerWidth===1366){
   if(!document.querySelector('#ranking').textContent.includes('first student'))throw Error('Solo ranking');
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
 await act('progress');
 await check('.overview');
 await check('.subject-week');
 await click('[data-id=focus]');
 await check('.question');
 if(!document.querySelector('.exam-top').textContent.includes('Topic practice'))throw Error('Focus drill missing');
 await act('submit');
 await check('.result-top');
 await act('home');
 await act('study');
 await check('.study');
 await check('.weekly-plan .plan-day:nth-of-type(7)');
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
