import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule,selectPractice} from '../mvp/practice.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {istDay,questionKey} from '../mvp/progress.mjs';

const day=86400000,start=Date.parse('2026-12-27T00:00:00+05:30');
const q={id:'first',subject:'Math',topic:'Addition'};
const key=questionKey(q);
const answered=(days,state='correct')=>({submittedAt:start+days*day,result:{rows:[{q,state}]}});
test('spaced intervals advance only when due, reset after a mistake and ignore skips',()=>{
  const history=[];
  for(const [d,delay] of [[0,1],[1,3],[4,7],[11,14],[25,30],[55,30]]){
    history.push(answered(d));
    assert.equal(schedule(history,start+d*day).get(key).due,istDay(start)+d+delay);
  }
  history.push(answered(56),answered(57,'unanswered'));
  assert.equal(schedule(history,start+57*day).get(key).due,istDay(start)+85);
  history.push(answered(58,'incorrect'));
  assert.equal(schedule(history,start+58*day).get(key).due,istDay(start)+59);
});
test('adaptive selection favours weak topics and overdue mistakes without hidden competition results',()=>{
  const same={...q,id:'same'},other={...q,id:'other',topic:'Geometry'};
  const pool=[other,same,q];
  const history=[answered(0,'incorrect')];
  assert.deepEqual(selectPractice(pool,history,start).adaptive,[same,other]);
  assert.deepEqual(selectPractice(pool,history,start+day).revision,[q]);
  assert.equal(selectPractice(pool,history,start+day).adaptive[0],q);
  assert.equal(schedule([{...history[0],competition:'hidden',deadline:start+day}],start).size,0);
});
async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  let now=start-10000;
  const api=service(db,()=>now);
  async function account(email='student@example.org'){
    const credentials={email,password:'local testing only'};
    let {session}=await api('POST','/register',credentials);
    return async(path,body,method=body?'POST':'GET')=>{
      if(path==='login'){session=(await api('POST','/login',credentials)).session;return;}
      return (await api(method,path,body,session)).data;
    };
  }
  return {db,call:await account(),account,advance:n=>now+=n};
}
test('one daily attempt per account per IST day, including simultaneous starts',async t=>{
  const {call,account,advance,db}=await setup(t);
  const daily=()=>call('/practice',{mode:'daily'});
  const plan=await call('/practice');
  assert.equal(plan.sessions[0].count,10);
  assert.doesNotMatch(JSON.stringify(plan),/"correct"|"options"|"prompt"/);
  const quizCount=async()=>(await call('/progress/today')).quizCount;
  assert.equal(await quizCount(),10);
  const [a,b]=await Promise.all([daily(),daily()]);
  assert.equal(await quizCount(),0);
  assert.equal(a.id,b.id);
  assert.equal((await db.all('SELECT id FROM attempts')).length,1);
  const other=await account('other@example.org');
  await assert.rejects(other('/attempts/'+a.id),{status:404});
  assert.notEqual((await other('/practice',{mode:'daily'})).id,a.id);
  await call('/attempts/'+a.id+'/submit',{seq:0});
  assert.equal((await daily()).id,a.id);
  assert.equal(await quizCount(),0);
  advance(10000);
  assert.equal(await quizCount(),10);
  assert.notEqual((await daily()).id,a.id);
});
test('graded daily answers feed progress and become due in the next revision session',async t=>{
  const {call,advance}=await setup(t);
  await assert.rejects(call('/practice',{mode:'revision'}),{status:409});
  const {id}=await call('/practice',{mode:'daily'});
  const path='/attempts/'+id;
  const a=await call(path);
  assert.equal(new Set(a.questions.map(q=>q.id)).size,10);
  const first=a.questions[0].id;
  await call(path,{seq:0,responses:{[first]:0},index:0,review:[]},'PUT');
  await call(path+'/submit',{seq:1});
  assert.equal((await call('/progress')).study.daily.at(-1).count,1);
  assert.equal((await call('/practice')).upcoming[0].count,1);
  advance(10000);
  const entry=await call('/practice',{mode:'revision'});
  assert.equal((await call('/practice',{mode:'revision'})).id,entry.id);
  const revision=await call('/attempts/'+entry.id);
  assert.equal(revision.questions.length,1);
  assert.equal(revision.questions[0].id,first);
});
test('unreleased competitions and corrected sample keys stay out of new quizzes',async t=>{
  const {call,db}=await setup(t);
  const {tests}=await import('../src/questions.mjs');
  const {id}=await call('/practice',{mode:'daily'});
  const a=await call('/attempts/'+id);
  const first=tests[0].questions[0].id;
  const second=tests[0].questions[1].id;
  await db.run('INSERT INTO corrections VALUES (?,?)',JSON.stringify([first,1]),'{}');
  const reserved=tests[0].questions.find(q=>q.id===second);
  await db.run('INSERT INTO competitions VALUES (?,?,?,?,?,?,?)','reserved','test',1,start,start+day,(await db.one('SELECT id FROM users')).id,JSON.stringify({questions:[reserved]}));
  const adaptive=await call('/practice',{mode:'adaptive'});
  const current=await call('/attempts/'+adaptive.id);
  assert.ok(current.questions.every(q=>![first,second].includes(q.id)));
  assert.deepEqual((await call('/attempts/'+id)).questions,a.questions);
});

test('focus drills are personal, resumable and clear after a correct retry',async t=>{
  const {call,account,advance}=await setup(t);
  const a=await call('/attempts',{testId:'demo-mock'});
  const finish=async(id,choice)=>{
    const path='/attempts/'+id;
    await call(path,{seq:0,index:0,review:[],responses:{q1:choice}},'PUT');
    await call(path+'/submit',{seq:1});
  };
  await finish(a.id,0);
  const data=await call('/progress');
  const [focus]=data.focus;
  assert.equal(focus.topic,'Percentages');
  assert.equal(focus.questions,undefined);
  assert.equal(focus.wrong,1);
  const body={mode:'focus',focus:focus.key};
  const other=await account('other@example.org');
  await assert.rejects(other('/practice',body),{status:409});
  advance(7*day);
  await call('login');
  const {id}=await call('/practice',body);
  assert.equal((await call('/practice',body)).id,id);
  const drill=await call('/attempts/'+id);
  assert.deepEqual(drill.questions.map(q=>q.id),['q1']);
  assert.equal(drill.questions[0].correct,undefined);
  await finish(id,1);
  const after=await call('/progress');
  assert.equal(after.focus.length,0);
  const [week]=after.study.subjectWeeks;
  assert.equal(week.recent.accuracy,100);
  assert.equal(week.prior.accuracy,0);
});

test('daily summary reflects personal goals and graded work without exposing answer keys',async t=>{
  const {call,account,advance}=await setup(t);
  const summary=()=>call('/progress/today');
  assert.equal((await summary()).week.accuracy,null);
  await call('/goal',{target:15},'PUT');
  const {id}=await call('/attempts',{testId:'demo-mock'});
  const path='/attempts/'+id;
  await call(path,{seq:0,index:0,responses:{q1:0,q2:1},review:[]},'PUT');
  assert.equal((await summary()).daily.at(-1).count,0);
  await call(path+'/submit',{seq:1});
  const data=await summary();
  assert.deepEqual([data.target,data.streak,data.best,data.week.accuracy,data.daily.at(-1).count],[15,1,1,50,2]);
  assert.equal(data.focus.topic,'Percentages');
  assert.equal(data.focus.questions,undefined);
  assert.equal(data.due,0);
  advance(10000);
  assert.equal((await summary()).due,2);
  const other=await account('fresh@example.org');
  const fresh=await other('/progress/today');
  assert.deepEqual([fresh.target,fresh.streak,fresh.focus],[10,0,null]);
});

test('review counts distinguish overdue from due today at IST midnight',()=>{
  const history=[answered(0,'incorrect')];
  const today=selectPractice([q],history,start+day);
  assert.deepEqual([today.due,today.overdue,today.missedDue],[1,0,1]);
  const later=selectPractice([q],history,start+2*day);
  assert.deepEqual([later.due,later.overdue,later.missedDue],[1,1,1]);
});

test('focus ranks repeated mistakes before an isolated miss',async()=>{
  const {focusPlans}=await import('../mvp/practice.mjs');
  const pool=[q,...[1,2,3,4].map(i=>({...q,id:String(i),topic:'Division'}))];
  const rows=pool.map((q,i)=>({q,state:i===4?'correct':'incorrect'}));
  const plans=focusPlans(pool,[{submittedAt:start,result:{rows}}],start);
  assert.deepEqual(plans.map(p=>p.topic),['Division','Addition']);
});
