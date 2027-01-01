import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const credentials={email:'student@example.org',password:'example long test password'};
async function setup(t,file=':memory:'){
  const db=await database(file);
  t.after(()=>db.close());
  let now=1000;
  const api=service(db,()=>now);
  const {session}=await api('POST','/register',credentials);
  const call=async(method,path,body,token=session)=>(await api(method,path,body,token)).data;
  const a=await call('POST','/attempts',{testId:'demo-mock'});
  return {api,call,a,path:'/attempts/'+a.id,setTime:n=>{now=n;},session};
}
test('student isolation, credential validation and session revocation',async t=>{
  const {api,call,path}=await setup(t);
  const other=await api('POST','/register',{...credentials,email:'other@example.org',role:'admin'});
  assert.equal(other.data.role,'student');
  for(const [method,url] of [['GET',path],['PUT',path],['POST',path+'/submit']]){
    await assert.rejects(call(method,url,{},other.session),{status:404});
  }
  assert.deepEqual((await call('GET','/dashboard',{},other.session)).history,[]);
  await assert.rejects(api('POST','/login',{...credentials,password:'incorrect password'}),{status:401});
  await call('POST','/logout');
  await assert.rejects(call('GET',path),{status:401});
  const login=await api('POST','/login',credentials);
  assert.equal((await call('GET',path,{},login.session)).seq,0);
});
test('no key leakage, stale updates rejected, score and deadline server owned',async t=>{
  const {a,call,path}=await setup(t);
  assert.doesNotMatch(JSON.stringify(a),/"correct"|"explanation"|"snapshot"/);
  const edit={seq:0,responses:{q1:1,q2:0},index:2,review:['q1'],deadline:1,score:999};
  await assert.rejects(call('PUT',path,{...edit,index:100}),{status:400});
  const saved=await call('PUT',path,edit);
  assert.equal(saved.deadline,a.deadline);
  await assert.rejects(call('PUT',path,edit),{status:409});
  await assert.rejects(call('POST',path+'/submit',{seq:0}),{status:409});
  const finish=()=>call('POST',path+'/submit',{seq:1,score:999});
  const [first,second]=await Promise.all([finish(),finish()]);
  assert.deepEqual(first,second);
  assert.equal(first.result.score,0.75);
  assert.deepEqual(first.marking,{marks:1,penalty:0.25});
  assert.equal(first.elapsedSeconds,0);
  assert.equal(a.marking,undefined);
  assert.equal((await call('PUT',path,edit)).result.score,0.75);
  assert.equal((await call('GET','/dashboard')).history.length,1);
});
test('late writes cannot alter answers, sessions expire',async t=>{
  const {a,call,path,setTime}=await setup(t);
  setTime(a.deadline+1);
  const result=await call('PUT',path,{seq:0,responses:{q1:1},index:0,review:[]});
  assert.equal(result.submittedAt,a.deadline);
  assert.equal(result.elapsedSeconds,24*60);
  assert.equal(result.result.score,0);
  setTime(86401000);
  await assert.rejects(call('GET',path),{status:401});
});
test('second database connection recovers saved answers and frozen questions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'prepjk-'));
  const file=join(dir,'practice.sqlite');
  const {call,path,session}=await setup(t,file);
  const saved=await call('PUT',path,{seq:0,responses:{q1:1},index:1,review:['q1']});
  const db=await database(file);
  t.after(()=>db.close());
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const read=service(db,()=>1000);
  assert.deepEqual((await read('GET',path,{},session)).data,saved);
});

test('HTTP handler sets session cookie, serves student UI and blocks question bank',async t=>{
  const {handler}=await import('../mvp/server.mjs');
  const {api}=await setup(t);
  const handle=handler(api);
  async function send(url,method='GET',body={},cookie='',origin='http://localhost'){
    const req={setEncoding(){},url,method,headers:{host:'localhost',cookie,origin,'content-type':'application/json'},
      socket:{remoteAddress:'test'},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
    const res={status:200,headers:{},setHeader(k,v){this.headers[k]=v;},
      writeHead(s){this.status=s;return this;},end(data){this.data=data;}};
    await handle(req,res);
    return res;
  }
  assert.match(String((await send('/')).data),/student.mjs/);
  assert.equal((await send('/questions.mjs')).status,404);
  assert.equal((await send('/api/dashboard')).status,401);
  assert.equal((await send('/api/login','POST',credentials,'','http://other')).status,403);
  const login=await send('/api/login','POST',credentials);
  const cookie=login.headers['Set-Cookie'];
  assert.match(cookie,/HttpOnly; SameSite=Strict/);
  const dashboard=await send('/api/dashboard','GET',{},cookie.split(';')[0]);
  assert.equal(JSON.parse(dashboard.data).tests.length,5);
  assert.doesNotMatch(dashboard.data,/"correct"|"explanation"/);
});

