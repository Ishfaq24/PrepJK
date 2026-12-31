import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {handler} from '../mvp/server.mjs';
import {service} from '../mvp/service.mjs';
import {database} from '../mvp/database.mjs';

async function serve(t,api,options){
  const server=createServer(handler(api,options));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  return (path,init)=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,init);
}

test('health stays available through database failure, timeout and recovery',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  let calls=0,mode='ok',release;
  const api=service({one(...args){
    calls++;
    if(mode==='down')throw Error('private error');
    if(mode==='slow')return new Promise(resolve=>{release=resolve;});
    return db.one(...args);
  }});
  const get=await serve(t,api,{readyTimeout:30});
  assert.deepEqual(await (await get('ready')).json(),{status:'ready'});
  mode='down';
  const down=await get('ready');
  assert.equal(down.status,503);
  assert.doesNotMatch(await down.text(),/private/);
  mode='slow';
  assert.equal((await get('ready')).status,503);
  assert.equal((await get('ready')).status,503);
  assert.equal((await get('health')).status,200);
  assert.equal(calls,3);
  mode='ok';
  release();
  assert.equal((await get('ready')).status,200);
  assert.equal(calls,4);
});

test('HTTPS origin, secure cookies, safe errors and UTF-8 payload limits',async t=>{
  const publicOrigin='https://practice.example.org';
  assert.throws(()=>handler(()=>{},{publicOrigin:'http://example.org'}));
  const get=await serve(t,async(method,path)=>{
    if(path==='/error')throw Object.assign(Error('private'),{status:503});
    return {data:{},session:'a'.repeat(64)};
  },{publicOrigin});
  const post=(body,origin=publicOrigin,type='application/json; charset=utf-8')=>
    get('login',{method:'POST',headers:{origin,'content-type':type},body});
  const ok=await post('{}');
  assert.match(ok.headers.get('set-cookie'),/; Secure/);
  assert.equal(ok.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await post('{}','https://other.example.org')).status,403);
  assert.equal((await post('{}',publicOrigin,'text/plain')).status,415);
  assert.equal((await post('{')).status,400);
  assert.equal((await post(JSON.stringify({s:'क'.repeat(11000)}))).status,413);
  assert.deepEqual(await (await get('error')).json(),{error:'Server error'});
});

test('authentication throttle returns retry time and resets after one minute',async t=>{
  let now=100;
  const get=await serve(t,service({},()=>now));
  const login=()=>get('login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  for(let i=0;i<15;i++)assert.equal((await login()).status,400);
  now+=10000;
  const blocked=await login();
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers.get('retry-after'),'50');
  now+=50000;
  assert.equal((await login()).status,400);
});

test('sign out everywhere revokes only sessions of the current account',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  const credentials={email:'one@example.org',password:'Synthetic-pass-123'};
  const first=await api('POST','/register',credentials);
  const second=await api('POST','/login',credentials);
  const other=await api('POST','/register',{...credentials,email:'two@example.org'});
  await assert.rejects(api('POST','/logout-all'),{status:401});
  const result=await api('POST','/logout-all',{},first.session);
  assert.equal(result.session,'');
  for(const {session} of [first,second])
    await assert.rejects(api('GET','/profile',{},session),{status:401});
  assert.equal((await api('GET','/profile',{},other.session)).data.email,'two@example.org');
});

test('API telemetry correlates errors without recording sensitive fields',async t=>{
  const events=[];
  const request=await serve(t,async()=>{throw Error('private-value');},{production:true,log:e=>events.push(e)});
  const response=await request('private-value?secret=private-value',{method:'POST',
    headers:{'Content-Type':'application/json',cookie:'private-value'},body:'{"password":"private-value"}'});
  assert.equal(response.status,500);
  await response.text();
  assert.equal(events.length,1);
  assert.equal(events[0].id,response.headers.get('x-request-id'));
  assert.equal(events[0].route,'other');
  assert.equal(events[0].status,500);
  assert.ok(events[0].ms>=0);
  assert.ok(!JSON.stringify(events).includes('private-value'));
  assert.match(response.headers.get('content-security-policy'),/form-action 'self'/);
  assert.equal(response.headers.get('cross-origin-resource-policy'),'same-origin');
});

test('webhook preserves signed request bytes without requiring a browser session',async t=>{
 const raw='{"event": "test", "note":"₹"}\n';
 const request=await serve(t,()=>assert.fail('unexpected session route'),{
   onWebhook:(bytes,sig)=>{
     assert.deepEqual(bytes,Buffer.from(raw));
     assert.equal(sig,'example');
     return {received:true};
   }
 });
 const result=await request('billing/webhook',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':'example'},body:raw});
 assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{received:true});
});

test('only the configured proxy can separate authentication limits by client',async t=>{
  const origin='https://stage.example.org';
  for(const trustedProxy of ['','127.0.0.1']){
    const request=await serve(t,service({},()=>1),{publicOrigin:origin,trustedProxy});
    const login=ip=>request('login',{method:'POST',headers:{origin,'content-type':'application/json','x-real-ip':ip},body:'{}'});
    for(let i=0;i<15;i++)assert.equal((await login('192.0.2.1')).status,400);
    assert.equal((await login('192.0.2.1')).status,429);
    assert.equal((await login('192.0.2.2')).status,trustedProxy?400:429);
  }
});

test('readiness recovers even when the original database probe never returns',async t=>{
  let calls=0;
  const get=await serve(t,()=>++calls===1?new Promise(()=>{}):Promise.resolve(),{readyTimeout:15});
  assert.equal((await get('ready')).status,503);
  await new Promise(resolve=>setTimeout(resolve,70));
  assert.equal((await get('ready')).status,200);
  assert.equal(calls,2);
});

test('temporary connection failure is retryable without exposing database details',async t=>{
  const get=await serve(t,()=>{throw Object.assign(Error('private host'),{code:'ECONNRESET'});});
  const response=await get('dashboard');
  assert.equal(response.status,503);
  assert.equal(response.headers.get('retry-after'),'5');
  assert.doesNotMatch(await response.text(),/private host/);
});
