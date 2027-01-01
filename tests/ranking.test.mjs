import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {tests} from '../src/questions.mjs';

async function fixture(t){
 const db=await database(':memory:');
 t.after(()=>db.close());
 const api=service(db);
 const test=tests[0];
 async function join(name){
   const {session}=await api('POST','/register',{email:name+'@example.org',password:'Synthetic-pass-123'});
   const call=async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
   async function finish(answer){
     const a=await call('/attempts',{testId:test.id});
     const path='/attempts/'+a.id;
     const saved=await call(path,{seq:a.seq,index:0,review:[],responses:{[test.questions[0].id]:answer}},'PUT');
     return call(path+'/submit',{seq:saved.seq});
   }
   return {call,finish};
 }
 const correct=test.questions[0].correct;
 return {db,join,correct,wrong:(correct+1)%4};
}

test('mock standings use personal best, shared rank, inclusive percentile and anonymous rows',async t=>{
 const {join,correct,wrong}=await fixture(t);
 const a=await join('alice'),b=await join('bob'),c=await join('cara');
 const first=await a.finish(wrong);
 const path='/rankings/'+first.id;
 assert.equal((await a.call(path)).total,1);
 await assert.rejects(b.call(path),{status:404});
 await a.finish(correct);
 await b.finish(correct);
 const last=await c.finish(wrong);
 const d=await join('dana'),e=await join('erin');
 await d.finish(wrong);
 const small=await a.call(path);
 assert.equal(small.total,4);
 assert.deepEqual(small.best,{score:1});
 assert.equal(small.leaders,undefined);
 assert.equal(small.average,undefined);
 await e.finish(correct);
 const result=await a.call(path);
 assert.equal(result.attempt,-0.25);
 assert.equal(result.best.score,1);
 assert.equal(result.average,0.5);
 assert.deepEqual(result.leaders.map(r=>[r.rank,r.percentile]),[[1,100],[1,100],[1,100],[4,40],[4,40]]);
 assert.equal(result.leaders.filter(r=>r.mine).length,1);
 assert.equal((await c.call('/rankings/'+last.id)).best.rank,4);
 assert.doesNotMatch(JSON.stringify(result),/alice|bob|cara|example|owner|[a-f0-9]{8}-/);
});

test('only completed equivalent mocks count and personal rank survives the top 20 cutoff',async t=>{
 const {db,join,wrong}=await fixture(t);
 const a=await join('student');
 const open=await a.call('/attempts',{testId:tests[0].id});
 await assert.rejects(a.call('/rankings/'+open.id),{status:409});
 const finished=await a.finish(wrong);
 const path='/rankings/'+finished.id;
 const state=JSON.parse(db.one('SELECT state FROM attempts WHERE id=?',finished.id).state);
 for(let i=0;i<24;i++){
   const id='peer'+i;
   db.run('INSERT INTO users VALUES (?,?,?,?,?)',id,id+'@example.org','s','h',i===23?'admin':'student');
   const entry={...state,revision:i===22?2:1,result:{...state.result,score:1}};
   db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',id,id,1,JSON.stringify(entry));
 }
 const result=await a.call(path);
 assert.equal(result.total,23);
 assert.equal(result.best.rank,23);
 assert.equal(result.leaders.length,20);
 for(const flag of ['competition','practice']){
   db.run('UPDATE attempts SET state=? WHERE id=?',JSON.stringify({...state,[flag]:'private'}),finished.id);
   await assert.rejects(a.call(path),{status:409});
 }
});
