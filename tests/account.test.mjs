import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const email='test@example.org',current='local test password',password='changed test password';
async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  const {session}=await api('POST','/register',{email,password:current});
  const call=async(path,body,method=body?'POST':'GET',token=session)=>
    (await api(method,path,body,token)).data;
  return {db,call,api};
}

test('profile is private and cannot change role or email',async t=>{
  const {api,call}=await setup(t);
  const profile=await call('/profile',{name:' Sam ',target:'JKSSB',role:'admin',email:'new@example.org'},'PUT');
  assert.deepEqual(profile,{name:'Sam',target:'JKSSB',email,role:'student',hasCode:false});
  assert.equal((await call('/dashboard')).target,'JKSSB');
  await assert.rejects(call('/profile',{name:'a'.repeat(81),target:''},'PUT'),{status:400});
  const other=await api('POST','/register',{email:'other@example.org',password});
  assert.equal((await call('/profile',{},'GET',other.session)).name,'');
  await assert.rejects(api('GET','/profile'),{status:401});
});

test('password change needs current password and invalidates sessions and recovery',async t=>{
  const {api,call}=await setup(t);
  const other=await api('POST','/login',{email,password:current});
  const {code}=await call('/recovery',{current});
  await assert.rejects(call('/password',{current:'wrong password',password}),{status:400});
  await assert.rejects(call('/password',{current,password:'bad'}),{status:400});
  await call('/password',{current,password});
  await assert.rejects(call('/profile'),{status:401});
  await assert.rejects(call('/profile',{},'GET',other.session),{status:401});
  await assert.rejects(call('/reset',{email,code,password:current}),{status:400});
  await assert.rejects(call('/login',{email,password:current}),{status:401});
  assert.equal((await call('/login',{email,password})).email,email);
});

test('recovery code is hashed, replaceable and single use under concurrent resets',async t=>{
  const {call,db}=await setup(t);
  await assert.rejects(call('/recovery',{current:'invalid password'}),{status:400});
  const old=await call('/recovery',{current});
  const {code}=await call('/recovery',{current});
  const row=await db.one('SELECT * FROM recovery');
  assert.ok(!JSON.stringify(row).includes(code));
  assert.equal((await call('/profile')).hasCode,true);
  const reset=value=>call('/reset',{email,code:value,password},'POST','');
  await assert.rejects(reset(old.code),{status:400});
  const results=await Promise.allSettled([reset(code),reset(code)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(reset(code),{status:400});
  await assert.rejects(call('/profile'),{status:401});
  assert.equal((await call('/login',{email,password})).email,email);
});
test('admin counts current revisions, includes attempts and omits account details',async t=>{
  const {call,db}=await setup(t);
  for(const role of ['student','author','reviewer']){
    await db.run('UPDATE users SET role=?',role);
    await assert.rejects(call('/admin/stats'),{status:403});
  }
  await db.run("UPDATE users SET role='admin'");
  const q=await call('/bank',{question:{subject:'Math',topic:'Addition',prompt:'1+1?',options:['0','1','2','3'],correct:2,explanation:'Two ones',source:'Sample'}});
  await call('/bank/'+q.id,{action:'submit',revision:1});
  const a=await call('/attempts',{testId:'demo-mock'});
  await call('/attempts/'+a.id+'/submit',{seq:0});
  await call('/attempts',{testId:'demo-mock'});
  const stats=await call('/admin/stats');
  assert.deepEqual(stats.attempts,{active:1,completed:1});
  assert.deepEqual(stats.questions,{draft:0,review:1,approved:0,archived:0});
  assert.equal(stats.roles.admin,1);
  assert.equal(stats.mocks.published,0);
  assert.ok(!JSON.stringify(stats).includes(email));
});
