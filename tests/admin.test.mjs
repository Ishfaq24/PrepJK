import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  let now=10000;
  const api=service(db,()=>now);
  const sign=async(name,route='/register')=>{
    const {session}=await api('POST',route,{email:name+'@example.org',password:'admin tests 2026'});
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  };
  const admin=await sign('admin'),student=await sign('learner');
  await db.run("UPDATE users SET role='admin' WHERE email='admin@example.org'");
  return {admin,student,sign,db,advance:ms=>{now+=ms;}};
}
const users='/admin/users',stats='/admin/stats';
test('user directory excludes credentials and limits access to admins',async t=>{
  const {admin,student,db}=await setup(t);
  for(const role of ['student','author','reviewer']){
    await db.run("UPDATE users SET role=? WHERE email='learner@example.org'",role);
    await assert.rejects(student(users),{status:403});
    await assert.rejects(student(users,{},'PUT'),{status:403});
  }
  const {accounts}=await admin(users);
  assert.equal(accounts.length,2);
  assert.deepEqual(Object.keys(accounts[0]).sort(),['attempts','email','id','name','role']);
  const id=accounts.find(a=>a.role==='admin').id;
  await assert.rejects(admin(users,{id,previous:'student',role:'reviewer'},'PUT'),{status:403});
  await assert.rejects(admin(users,{id,previous:'student',role:'admin'},'PUT'),{status:400});
});
test('role change revokes sessions, records one event and rejects stale edits',async t=>{
  const {admin,student,sign}=await setup(t);
  const second=await sign('learner','/login');
  const id=(await admin(users)).accounts.find(a=>a.role==='student').id;
  const change={id,previous:'student',role:'author'};
  await admin(users,change,'PUT');
  for(const fn of [student,second])await assert.rejects(fn('/dashboard'),{status:401});
  const fresh=await sign('learner','/login');
  await assert.rejects(admin(users,change,'PUT'),{status:409});
  assert.equal((await fresh('/dashboard')).role,'author');
  assert.equal((await admin(users)).changes.length,1);
});
test('failed audit insert rolls back both role and session updates',async t=>{
  const {admin,student,db}=await setup(t);
  const id=(await admin(users)).accounts.find(a=>a.role==='student').id;
  await db.run("CREATE TRIGGER reject_audit BEFORE INSERT ON role_changes BEGIN SELECT RAISE(ABORT,'test failure'); END");
  await assert.rejects(admin(users,{id,previous:'student',role:'reviewer'},'PUT'),/test failure/);
  assert.equal((await student('/dashboard')).role,'student');
});
test('performance metrics exclude active attempts and include expired scores',async t=>{
  const {admin,student,advance}=await setup(t);
  const a=await student('/attempts',{testId:'demo-mock'});
  const path='/attempts/'+a.id;
  await student(path,{seq:0,index:1,review:[],responses:{q1:1,q2:0}},'PUT');
  await student(path+'/submit',{seq:1});
  await student('/attempts',{testId:'demo-mock'});
  const before=await admin(stats);
  assert.equal(before.performance[0].average,3);
  assert.equal(before.performance[0].accuracy,50);
  assert.equal(before.performance[0].started,2);
  assert.equal(before.performance[0].completed,1);
  advance(24*60000);
  const after=await admin(stats);
  assert.equal(after.performance[0].average,2);
  assert.equal(after.performance[0].accuracy,50);
  assert.equal(after.performance[0].completed,2);
  assert.doesNotMatch(JSON.stringify(after),/learner@example|responses|password|explanation/);
});
test('quality metrics track approval, reports and superseded answer keys',async t=>{
  const {admin,student,sign,db}=await setup(t);
  const reviewer=await sign('reviewer');
  await db.run("UPDATE users SET role='reviewer' WHERE email='reviewer@example.org'");
  const q=await admin('/bank',{question:{subject:'Math',topic:'Sum',difficulty:'medium',prompt:'2+3?',options:['4','5','6','7'],correct:0,explanation:'Test fixture',source:'Original'}});
  await admin('/bank/'+q.id,{action:'submit',revision:1});
  await reviewer('/bank/'+q.id,{action:'approve',revision:2,reviewAnswer:0,rights:'Original test fixture'});
  const m=await admin('/mocks',{action:'save',title:'Sum',ids:[q.id],minutes:5,marks:1,penalty:0});
  await admin('/mocks/'+m.id,{action:'publish',revision:1});
  const a=await student('/attempts',{testId:m.id,revision:2});
  await student('/attempts/'+a.id+'/submit',{seq:0});
  const report=await student('/reports',{attempt:a.id,question:q.id,kind:'key',proposed:1,reason:'Check sum'});
  assert.equal((await admin(stats)).quality.open,1);
  await reviewer('/reports/'+report.id,{action:'propose',revision:1,correct:1,explanation:'The sum is five.'});
  assert.equal((await admin(stats)).quality.pending,1);
  await admin('/reports/'+report.id,{action:'approve',revision:2});
  const data=await admin(stats);
  assert.deepEqual(data.quality,{open:0,pending:0,corrections:1,outdated:1});
  assert.equal(data.questions.review,1);
  assert.equal(data.difficulty.medium,0);
  assert.deepEqual(data.subjects,[{name:'Math',total:1,approved:0}]);
  assert.equal(data.performance[0].accuracy,null);
});
