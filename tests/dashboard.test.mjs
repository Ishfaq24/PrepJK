import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {tests} from '../src/questions.mjs';
import {startAttempt,submit,evaluate} from '../src/engine.mjs';

test('dashboard masks early scores and finalizes expired attempts once',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  let now=100;
  const api=service(db,()=>now);
  const register=async email=>(await api('POST','/register',{email,password:'synthetic student 123'})).session;
  const session=await register('student@example.org');
  const {id}=db.one('SELECT id FROM users');
  const other=await register('other@example.org');
  const active=startAttempt(tests[0],1);
  const early={...submit(active,2),competition:'event'};
  early.result=evaluate(early.snapshot,early);
  for(const [key,started,state] of [['active',1,active],['early',2,early]]){
    db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',key,id,started,JSON.stringify(state));
  }
  const history=async token=>(await api('GET','/dashboard',{},token)).data.history;
  assert.deepEqual(await history(other),[]);
  const [hidden,open]=await history(session);
  assert.equal(hidden.id,'early');
  assert.equal(hidden.waiting,true);
  assert.equal('score' in hidden,false);
  assert.equal('max' in hidden,false);
  assert.equal(open.submittedAt,null);
  assert.deepEqual(open.progress,{question:1,total:24,answered:0});
  assert.equal('progress' in hidden,false);
  now=active.deadline;
  const [released,expired]=await history(session);
  assert.equal(released.score,0);
  assert.equal(released.max,early.result.max);
  assert.equal(expired.submittedAt,now);
  assert.equal(expired.seq,1);
  assert.deepEqual(await history(session),[released,expired]);
});

test('history pages handle tied starts, new submissions, older drafts and account boundaries',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db,()=>100);
  const register=async email=>(await api('POST','/register',{email,password:'synthetic student 123'})).session;
  const session=await register('owner@example.org');
  const {id}=db.one('SELECT id FROM users');
  const other=await register('other@example.org');
  const active=startAttempt(tests[0],1);
  const done=submit(active,2);
  done.result=evaluate(done.snapshot,done);
  const insert=(key,time,a)=>db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',key,id,time,JSON.stringify(a));
  for(let i=0;i<41;i++)insert(String(i).padStart(2,'0'),1,done);
  insert('draft',0,active);
  const get=async(path,token=session)=>(await api('GET',path,{},token)).data;
  const first=await get('/dashboard');
  assert.equal(first.total,42);
  assert.equal(first.history.length,21);
  assert.equal(first.history.at(-1).id,'draft');
  assert.deepEqual((await get(first.next,other)).history,[]);
  await assert.rejects(get('/history/invalid/part'),{status:400});
  insert('new',3,done);
  const second=await get(first.next),last=await get(second.next);
  assert.equal(last.next,null);
  const completed=[...first.history,...second.history,...last.history].filter(h=>h.submittedAt!==null);
  assert.deepEqual(completed.map(h=>h.id),Array.from({length:41},(_,i)=>String(40-i).padStart(2,'0')));
});
