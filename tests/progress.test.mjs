import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  let now=1000;
  const api=service(db,()=>now);
  async function account(name){
    const {session}=await api('POST','/register',{email:name+'@example.org',password:'unique sample password'});
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  }
  const call=await account('first');
  const start=()=>call('/attempts',{testId:'demo-mock'});
  const finish=async(a,responses)=>{
    now+=10;
    await call('/attempts/'+a.id,{seq:0,responses,index:0,review:[]},'PUT');
    return call('/attempts/'+a.id+'/submit',{seq:1});
  };
  return {account,call,start,finish,advance:ms=>{now+=ms;}};
}
test('progress excludes active attempts and handles negative marks and skips',async t=>{
  const {call,start,finish}=await setup(t);
  const a=await start();
  const initial=await call('/progress');
  assert.deepEqual(initial.trend,[]);
  assert.equal(initial.total.accuracy,null);
  await finish(a,{q1:0});
  const report=await call('/progress');
  assert.equal(report.trend[0].score,-0.25);
  assert.equal(report.trend[0].percent,-1);
  assert.equal(report.total.unanswered,23);
  assert.equal(report.subjects.find(s=>s.subject==='English').accuracy,null);
  assert.equal(report.weak[0].topic,'Percentages');
  assert.equal(report.missed[0].q.id,'q1');
});
test('latest graded response controls revision queue and history keeps earlier errors',async t=>{
  const {call,start,finish}=await setup(t);
  await finish(await start(),{q1:0});
  await finish(await start(),{q1:0});
  await finish(await start(),{});
  assert.equal((await call('/progress')).missed.length,1);
  const last=await finish(await start(),{q1:1,q2:1});
  const report=await call('/progress');
  assert.equal(report.total.accuracy,50);
  assert.equal(report.trend[0].id,last.id);
  assert.equal(report.trend.length,4);
  assert.equal(report.missed.length,0);
  assert.equal(report.weak[0].incorrect,2);
});
test('bookmarks require owned completed attempts and persist across repeats',async t=>{
  const {call,start,finish,account}=await setup(t);
  const other=await account('other');
  const a=await start();
  const body={attempt:a.id,question:'q1',saved:true};
  const save=(user,changes={})=>user('/bookmarks',{...body,...changes},'PUT');
  await assert.rejects(save(call),{status:409});
  await finish(a,{q1:0});
  await assert.rejects(save(call,{question:'invalid'}),{status:404});
  await save(call);
  await save(call);
  const later=await finish(await start(),{q1:1});
  assert.deepEqual(later.bookmarked,['q1']);
  assert.equal((await call('/progress')).saved.length,1);
  await assert.rejects(save(other),{status:404});
  await assert.rejects(save(other,{saved:false}),{status:404});
  assert.deepEqual((await other('/progress')).saved,[]);
  assert.deepEqual((await other('/progress')).trend,[]);
  await save(call,{attempt:later.id,saved:false});
  assert.deepEqual((await call('/progress')).saved,[]);
  assert.equal((await call('/attempts/'+a.id)).result.score,-0.25);
});
test('expired attempts count once even before opening dashboard',async t=>{
  const {call,start,advance}=await setup(t);
  const a=await start();
  advance(24*60000);
  const report=await call('/progress');
  assert.equal(report.trend[0].submittedAt,a.deadline);
  assert.equal(report.total.unanswered,24);
  assert.deepEqual(await call('/progress'),report);
});
import {studyPlan} from '../mvp/progress.mjs';
const day=86400000;
const midnight=Date.parse('2026-12-27T00:00:00+05:30');
function practice(submittedAt,states){
  return {submittedAt,result:{rows:states.map((state,i)=>({q:{id:'item'+i,subject:'Math',topic:'Fractions'},state}))}};
}

test('IST day rollover, gaps, repeats, skips and streak grace period',()=>{
  const history=[practice(midnight-4*day,['correct']),practice(midnight-2*day,['correct']),
    practice(midnight-1,['incorrect']),practice(midnight,['unanswered'])];
  const before=studyPlan(history,[],midnight);
  assert.equal(before.streak,2);
  assert.equal(before.daily.at(-1).count,0);
  assert.equal(before.daily.at(-2).count,1);
  history.push(practice(midnight+1,['incorrect']),practice(midnight+2,['correct']));
  const after=studyPlan(history,[],midnight+3);
  assert.equal(after.daily.at(-1).count,1);
  assert.equal(after.streak,3);
  assert.equal(after.mastery[0].answered,1);
  assert.equal(after.mastery[0].correct,1);
  assert.equal(after.mastery[0].level,'Limited evidence');
  const gap=studyPlan(history,[],midnight+2*day);
  assert.equal(gap.best,3);
  assert.equal(gap.streak,0);
});
test('mastery caps evidence at ten and weekly accuracy includes repeats',()=>{
  const history=[practice(midnight-7*day,['incorrect']),practice(midnight-1,Array(11).fill('correct')),
    practice(midnight,['incorrect','incorrect'])];
  const plan=studyPlan(history,[],midnight);
  assert.equal(plan.mastery[0].answered,10);
  assert.equal(plan.mastery[0].accuracy,80);
  assert.equal(plan.mastery[0].level,'Strong');
  assert.equal(plan.week[0].answered,13);
  assert.equal(plan.week[1].accuracy,0);
  assert.deepEqual(plan.recommendations,[]);
});
test('daily goals persist privately and recommendations contain no answer keys',async t=>{
  const {call,account,start,finish}=await setup(t);
  const other=await account('second');
  for(const target of [0,301,0.5,'20'])await assert.rejects(call('/goal',{target},'PUT'),{status:400});
  await call('/goal',{target:25},'PUT');
  const a=await start();
  assert.equal((await call('/progress')).study.streak,0);
  await finish(a,{q1:0});
  const plan=(await call('/progress')).study;
  assert.equal(plan.target,25);
  assert.equal(plan.recommendations[0].test.id,'section-0');
  assert.equal(plan.recommendations[0].test.questions,undefined);
  assert.equal(plan.recommendations[0].topic,'Percentages');
  const privatePlan=(await other('/progress')).study;
  assert.equal(privatePlan.target,10);
  assert.equal(privatePlan.mastery.length,0);
});

import {weeklySchedule} from '../mvp/progress-ui.mjs';
test('weekly schedule carries overdue reviews across months and recalculates goals',()=>{
 const plan={target:5,daily:[{date:'2026-12-31',count:3}],reviews:{due:8,upcoming:[{date:'2027-01-01',count:2}]},recommendations:[{topic:'Fractions'},{topic:'English'}]};
 const days=weeklySchedule(plan);
 assert.equal(days.length,7);
 assert.equal(days[1].date,'2027-01-01');
 assert.deepEqual(days.slice(0,3).map(d=>[d.revise,d.practice]),[[2,0],[5,0],[3,2]]);
 assert.equal(days[2].focus.topic,'Fractions');
 assert.equal(days[3].focus.topic,'English');
 plan.target=1;
 assert.equal(weeklySchedule(plan).at(-1).backlog,4);
});
