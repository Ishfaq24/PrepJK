import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  async function account(name,role='student'){
    const email=name+'@example.org';
    const {session}=await api('POST','/register',{email,password:'example testing only'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  }
  const student=await account('first'),other=await account('other');
  const reviewer=await account('reviewer','reviewer'),admin=await account('admin','admin');
  return {student,other,reviewer,admin,db};
}
const challenge={kind:'key',question:'q1',proposed:0,reason:'Please check the key.'};
const fix={action:'propose',revision:1,correct:0,explanation:'Test correction.'};
const approve={action:'approve',revision:2};

test('report access, ownership, duplicate prevention and dismissal',async t=>{
  const {student,other,reviewer}=await setup(t);
  const {id}=await student('/attempts',{testId:'demo-mock'});
  const body={...challenge,attempt:id};
  await assert.rejects(student('/reports',body),{status:409});
  await student('/attempts/'+id+'/submit',{seq:0});
  await assert.rejects(other('/reports',body),{status:404});
  await assert.rejects(student('/reports',{...body,proposed:1}),{status:400});
  await assert.rejects(student('/reports',{...body,question:'missing'}),{status:404});
  const report=await student('/reports',body);
  await assert.rejects(student('/reports',body),{status:409});
  assert.deepEqual(await other('/reports'),[]);
  await assert.rejects(student('/reports/queue'),{status:403});
  const path='/reports/'+report.id;
  await assert.rejects(student(path,fix),{status:403});
  await reviewer(path,{action:'dismiss',revision:1,reason:'Key checked.'});
  assert.equal((await student('/reports'))[0].decision,'Key checked.');
  await assert.rejects(reviewer(path,fix),{status:409});
});
test('independent approval annotates affected results and preserves scores',async t=>{
  const {student,other,reviewer,admin}=await setup(t);
  const a=await student('/attempts',{testId:'demo-mock'});
  const path='/attempts/'+a.id;
  await student(path,{seq:0,responses:{q1:0},index:0,review:[]},'PUT');
  const original=await student(path+'/submit',{seq:1});
  const b=await other('/attempts',{testId:'section-0'});
  await other('/attempts/'+b.id+'/submit',{seq:0});
  const active=await other('/attempts',{testId:'demo-mock'});
  const r=await student('/reports',{...challenge,attempt:a.id});
  const url='/reports/'+r.id;
  await reviewer(url,fix);
  await assert.rejects(reviewer(url,approve),{status:403});
  const [item]=await admin('/reports/queue');
  assert.deepEqual(item.impact,{active:1,completed:2,changed:1});
  assert.equal(item.attempt,undefined);
  await admin(url,approve);
  const reviewed=await student(path);
  assert.deepEqual(reviewed.result,original.result);
  assert.equal(reviewed.corrections[0].correct,0);
  assert.equal((await other('/attempts/'+b.id)).corrections.length,1);
  assert.equal((await other('/attempts/'+active.id)).corrections.length,0);
  assert.equal((await student('/progress')).missed[0].q.correct,0);
  await assert.rejects(admin(url,approve),{status:409});
});
test('custom question correction creates an auditable revision without changing a published mock',async t=>{
  const {student,admin,reviewer}=await setup(t);
  const draft=await admin('/bank',{question:{subject:'Math',topic:'Addition',prompt:'1 + 1?',options:['2','3','4','5'],correct:1,source:'Test',explanation:'Incorrect fixture'}});
  const bank='/bank/'+draft.id;
  await admin(bank,{action:'submit',revision:1});
  await reviewer(bank,{action:'approve',revision:2,reviewAnswer:1,rights:'Original test fixture'});
  const mock=await admin('/mocks',{action:'save',title:'Math',ids:[draft.id],marks:1,minutes:5,penalty:0});
  await admin('/mocks/'+mock.id,{action:'publish',revision:1});
  const a=await student('/attempts',{testId:mock.id,revision:2});
  await student('/attempts/'+a.id+'/submit',{seq:0});
  const r=await student('/reports',{...challenge,attempt:a.id,question:draft.id});
  await reviewer('/reports/'+r.id,fix);
  await admin('/reports/'+r.id,approve);
  const rows=await admin(bank+'/history');
  assert.deepEqual(rows.map(row=>row.event),['correction','approve','submit','create']);
  assert.equal(rows[0].question.correct,0);
  assert.equal(rows[1].question.correct,1);
  assert.equal((await admin('/mocks'))[0].questions[0].correct,1);
  assert.equal((await admin('/mocks'))[0].correctionCount,1);
  await admin('/mocks/'+mock.id,{action:'unpublish',revision:2});
  await assert.rejects(admin('/mocks/'+mock.id,{action:'save',revision:3,title:'Math',ids:[draft.id],marks:1,minutes:5,penalty:0}),/approved questions/);
  await reviewer(bank,{action:'approve',revision:4,reviewAnswer:0,rights:'Original test fixture'});
  await admin('/mocks/'+mock.id,{action:'save',revision:3,title:'Math',ids:[draft.id],marks:1,minutes:5,penalty:0});
  const updated=await admin('/mocks/'+mock.id,{action:'publish',revision:4});
  assert.equal(updated.questions[0].correct,0);
  assert.equal((await student('/attempts/'+a.id)).result.rows[0].q.correct,1);
  await assert.rejects(student(bank+'/history'),{status:403});
});
