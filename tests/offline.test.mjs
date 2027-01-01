import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {snapshot} from '../mvp/snapshot.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {mergeDraft,outbox,pendingQuestions,synchronize} from '../mvp/offline.mjs';

async function setup(t,file=':memory:'){
  const db=await database(file);
  t.after(()=>db.close());
  let now=500;
  const backend=service(db,()=>now);
  const credentials={email:'offline@example.org',password:'test offline editing'};
  const {session}=await backend('POST','/register',credentials);
  const api=async(path,body,method=body?'POST':'GET')=>(await backend(method,path,body,session)).data;
  const a=await api('/attempts',{testId:'demo-mock'});
  const draft={seq:a.seq,responses:{q1:1},index:2,review:['q1']};
  return {api,a,draft,credentials,session,expire:()=>{now=a.deadline;}};
}
test('tab recovery persists only editable state and survives a lost acknowledgment',async t=>{
  const {api,a,draft}=await setup(t);
  const data=new Map();
  const storage=()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)});
  const queue=outbox(storage);
  queue.stage({...a,...draft});
  assert.deepEqual(outbox(storage).load(a.id),draft);
  assert.equal(queue.load('other'),null);
  const lost=async(...args)=>{await api(...args);throw Error('disconnected');};
  await assert.rejects(synchronize(lost,a.id,draft),/disconnected/);
  const recovered=await synchronize(api,a.id,queue.load(a.id));
  assert.equal(recovered.seq,1);
  assert.deepEqual(recovered.responses,draft.responses);
  queue.clear(a.id);
  assert.equal(queue.load(a.id),null);
  assert.equal(outbox(()=>{throw Error();}).stage(a),false);
});
test('stale drafts cannot replace answers from another tab',async t=>{
  const {api,a,draft}=await setup(t);
  await synchronize(api,a.id,draft);
  await assert.rejects(synchronize(api,a.id,{...draft,responses:{q1:2}}),{status:409});
  assert.equal((await api('/attempts/'+a.id)).responses.q1,1);
});
test('late offline sync returns the authoritative score',async t=>{
  const {api,a,draft,expire}=await setup(t);
  expire();
  const result=await synchronize(api,a.id,draft);
  assert.equal(result.result.score,0);
  assert.equal(result.submittedAt,a.deadline);
});
test('verified SQLite backup restores submitted scores, excludes sessions and refuses overwrite',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'prep-backup-'));
  const [live,copy,restored]=['live','copy','restore'].map(f=>join(dir,f+'.sqlite'));
  const {api,a,draft,credentials,session}=await setup(t,live);
  await synchronize(api,a.id,draft);
  await api('/attempts/'+a.id+'/submit',{seq:1});
  await api('/recovery',{current:credentials.password});
  snapshot(live,copy);
  assert.throws(()=>snapshot(live,copy),{code:'EEXIST'});
  snapshot(copy,restored,true);
  const db=await database(restored);
  t.after(()=>db.close());
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const backend=service(db);
  await assert.rejects(backend('GET','/dashboard',{},session),{status:401});
  assert.equal((await db.all('SELECT * FROM sessions')).length,0);
  assert.equal((await db.all('SELECT * FROM recovery')).length,0);
  const login=await backend('POST','/login',credentials);
  const history=(await backend('GET','/dashboard',{},login.session)).data.history;
  assert.equal(history[0].score,1);
  assert.equal((await api('/profile')).hasCode,true);
});
test('student screen retries offline answers, flags and navigation when online',async t=>{
  const {api,a}=await setup(t);
  const listeners={},data=new Map(),nav={},notice={
    insertAdjacentHTML(_,html){this.actions=html;},append(text){this.textContent+=text;}
  };
  const view={querySelector:()=>({}),querySelectorAll:()=>[]};
  const on=(name,fn)=>{listeners[name]=fn;};
  globalThis.document={addEventListener:on,querySelector:s=>({'#view':view,nav,'[role=alert]':notice})[s]};
  globalThis.addEventListener=on;
  globalThis.sessionStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  t.after(()=>{delete globalThis.document;delete globalThis.addEventListener;delete globalThis.sessionStorage;});
  t.mock.method(globalThis,'setInterval',()=>undefined);
  let online=true;
  t.mock.method(globalThis,'fetch',async(url,{method,body})=>{
    if(online==='html')return new Response('<html>Waking up</html>');
    if(online==='malformed')return Response.json({});
    if(!online)throw Error('Disconnected');
    try{
      return Response.json(await api(url.slice(4),body?JSON.parse(body):{},method));
    }catch(error){
      return Response.json({error:error.message},{status:error.status||500});
    }
  });
  async function idle(){
    for(let i=0;i<100&&nav.inert;i++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(view.inert,false);
  }
  async function click(action,id){
    listeners.click({target:{closest:()=>({dataset:{do:action,id}})}});
    await idle();
  }
  online=false;
  await import('../mvp/student.mjs?offline-test');
  await idle();
  assert.match(notice.textContent,/Could not load your tests/);
  online='malformed';
  await click('home');
  assert.match(notice.textContent,/Could not load your tests/);
  online=true;
  await click('home');
  assert.match(view.innerHTML,/workspace/);
  await click('open',a.id);
  online='html';
  await click('answer','1');
  assert.equal(data.size,1);
  assert.match(notice.textContent,/Retrying automatically/);
  online=false;
  await click('mark');
  await click('jump','1');
  await click('answer','2');
  assert.equal(data.size,1);
  assert.match(notice.textContent,/Retrying automatically/);
  assert.equal((await api('/attempts/'+a.id)).seq,0);
  online=true;
  listeners.online();
  await idle();
  const remote=await api('/attempts/'+a.id);
  assert.deepEqual(remote.responses,{q1:1,q2:2});
  assert.deepEqual(remote.review,['q1']);
  assert.equal(remote.index,1);
  assert.equal(data.size,0);
  await api('/attempts/'+a.id,{...remote,responses:{q1:3}},'PUT');
  await click('answer','1');
  assert.match(notice.actions,/Reload server copy/);
  assert.match(notice.actions,/Compare and combine/);
  assert.equal(data.size,1);
  t.after(()=>{delete globalThis.confirm;});
  globalThis.confirm=()=>false;
  await click('merge');
  assert.equal(data.size,1);
  assert.deepEqual((await api('/attempts/'+a.id)).responses,{q1:3});
  globalThis.confirm=()=>true;
  await click('merge');
  const merged=await api('/attempts/'+a.id);
  assert.deepEqual(merged.responses,{q1:3,q2:1});
  assert.equal(data.size,0);
  await api('/attempts/'+a.id,{...merged,responses:{q1:3}},'PUT');
  await click('answer','0');
  await click('reload');
  assert.equal(data.size,0);
  await click('answer','2');
  assert.deepEqual((await api('/attempts/'+a.id)).responses,{q1:3,q2:2});
});

test('reload with a newer edit recovers exactly one unacknowledged write',async t=>{
  const {api,a,draft}=await setup(t);
  let stored;
  const queue=outbox(()=>({setItem:(_,v)=>stored=v,getItem:()=>stored}));
  await synchronize(api,a.id,draft);
  queue.stage({...a,...draft,responses:{q1:2}},draft);
  const restored=queue.load(a.id);
  const saved=await synchronize(api,a.id,restored);
  assert.equal(saved.responses.q1,2);
  assert.equal(saved.seq,2);
  await synchronize(api,a.id,{...draft,seq:2});
  await assert.rejects(synchronize(api,a.id,restored),{status:409});
});

test('two lost replies and a reload preserve the newest answer and score',async t=>{
  const {api,a,draft}=await setup(t);
  let stored;
  const queue=outbox(()=>({setItem:(_,v)=>stored=v,getItem:()=>stored}));
  const lost=async(...args)=>{
    const result=await api(...args);
    if(args[2]==='PUT')throw Error('Lost reply');
    return result;
  };
  let local={...draft};
  for(const answer of [2,3]){
    await assert.rejects(synchronize(lost,a.id,local,local.inFlight,next=>{
      queue.stage({...a,...local,seq:next.seq,responses:{q1:answer}},next);
    }),/Lost reply/);
    local=queue.load(a.id);
  }
  assert.equal(local.seq,1);
  const saved=await synchronize(api,a.id,local);
  assert.equal(saved.seq,3);
  assert.equal(saved.responses.q1,3);
  const result=await api('/attempts/'+a.id+'/submit',{seq:saved.seq});
  assert.equal(result.responses.q1,3);
  assert.equal(result.result.score,-0.25);
});

test('invalid acknowledgements never confirm a draft',async t=>{
  const {a,draft}=await setup(t);
  for(const patch of [{id:'other'},{seq:0},{seq:3},{responses:{}}])
    await assert.rejects(synchronize(async()=>({...a,...draft,seq:1,...patch}),a.id,draft));
});

test('pending count includes clears and review changes once per question, ignoring navigation',()=>{
  const saved={responses:{a:0,b:1},review:['a','c'],index:0};
  assert.equal(pendingQuestions({...saved,index:1,review:['c','a']},saved),0);
  assert.equal(pendingQuestions({responses:{b:1,d:0},review:['b']},saved),4);
});

test('an edit reverted during an uncertain write stays pending until reconciled',()=>{
  const saved={responses:{},review:[]};
  const sent={responses:{a:0},review:['a']};
  assert.equal(pendingQuestions({...saved,inFlight:sent},saved),1);
  assert.equal(pendingQuestions(saved,sent),1);
  assert.equal(pendingQuestions(saved,saved),0);
});

test('combining tabs preserves unrelated answers and flags, with explicit same-answer conflicts',async t=>{
  const {api,a}=await setup(t);
  const base=await api('/attempts/'+a.id,{...a,responses:{q1:0,q2:1},review:['q2']},'PUT');
  const remote=await api('/attempts/'+a.id,{...base,responses:{q1:2,q2:1,q3:0},review:['q2','q3']},'PUT');
  const local={...base,responses:{q1:1},review:['q1']};
  const {changes,conflicts}=mergeDraft(base,local,remote);
  assert.deepEqual(conflicts,['Q1: here option 2, server option 3']);
  const saved=await synchronize(api,a.id,changes);
  assert.deepEqual(saved.responses,{q1:1,q3:0});
  assert.deepEqual(new Set(saved.review),new Set(['q1','q3']));
  assert.throws(()=>mergeDraft(null,local,remote),/original revision/);
});

test('a third write during conflict confirmation prevents a stale merge',async t=>{
  const {api,a,draft}=await setup(t);
  const remote=await api('/attempts/'+a.id,{...a,responses:{q2:1}},'PUT');
  const {changes}=mergeDraft(a,draft,remote);
  await api('/attempts/'+a.id,{...remote,responses:{q2:2}},'PUT');
  await assert.rejects(synchronize(api,a.id,changes),{status:409});
  assert.deepEqual((await api('/attempts/'+a.id)).responses,{q2:2});
});

test('expiry during conflict review freezes the last confirmed answer and score',async t=>{
  const {api,a,draft,expire}=await setup(t);
  const remote=await api('/attempts/'+a.id,{...a,responses:{q1:0}},'PUT');
  const {changes}=mergeDraft(a,draft,remote);
  expire();
  const closed=await synchronize(api,a.id,changes);
  const again=await api('/attempts/'+a.id+'/submit',{seq:changes.seq});
  assert.equal(closed.submittedAt,a.deadline);
  assert.deepEqual(closed.responses,{q1:0});
  assert.equal(again.seq,closed.seq);
  assert.deepEqual(again.result,closed.result);
});

test('question clock excludes pauses, combines revisits and stops at expiry',async()=>{
  const {questionClock}=await import('../mvp/offline.mjs');
  let now=0;
  const clock=questionClock(()=>now);
  clock.load(2,20000);
  clock.show(0);
  now=3000;
  clock.show(1);
  now=5000;
  clock.pause();
  now=12000;
  clock.show(0,false);
  now=14000;
  clock.show(0);
  now=15000;
  const cached=clock.snapshot();
  assert.deepEqual(cached,[4000,2000]);
  clock.load(2,20000,[3000,2000],cached);
  clock.show(1);
  now=23000;
  assert.deepEqual(clock.snapshot(),[4000,7000]);
  assert.deepEqual(clock.snapshot(),[4000,7000]);
});
