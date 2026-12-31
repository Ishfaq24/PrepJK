import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {handler,settings} from '../mvp/server.mjs';

test('Render fallback uses a validated HTTPS origin and respects explicit overrides',()=>{
 const env={NODE_ENV:'production',DATABASE_URL:'postgres://db/test',RENDER_EXTERNAL_URL:'https://prepjk.onrender.com'};
 assert.equal(settings(env).publicOrigin,env.RENDER_EXTERNAL_URL);
 assert.equal(settings({...env,PUBLIC_ORIGIN:'https://example.org'}).publicOrigin,'https://example.org');
 for(const url of ['http://example.org','https://example.org/path','https://example.org/'])
   assert.throws(()=>settings({...env,RENDER_EXTERNAL_URL:url}));
 assert.throws(()=>settings({...env,PUBLIC_ORIGIN:'http://example.org'}));
});

test('deployment settings prevent accidental local database fallback',()=>{
 const env={NODE_ENV:'production',PUBLIC_ORIGIN:'https://example.org',DATABASE_URL:'postgres://db/test'};
 assert.equal(settings({}).host,'127.0.0.1');
 assert.equal(settings({...env,HOST:'0.0.0.0'}).production,true);
 for(const patch of [{PORT:'0'},{PORT:'99999'},{PUBLIC_ORIGIN:'http://example.org'},{DATABASE_URL:''},{PUBLIC_ORIGIN:''}])
   assert.throws(()=>settings({...env,...patch}));
 assert.throws(()=>settings({HOST:'0.0.0.0'}));
});

test('static files revalidate while API replies remain private',async t=>{
 const server=createServer(handler(()=>{}, {production:true})).listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const url=base+'/student.mjs';
 const first=await fetch(url);
 const size=(await first.arrayBuffer()).byteLength;
 assert.ok(size>0);
 const tag=first.headers.get('etag');
 assert.ok(tag);
 const head=await fetch(url,{method:'HEAD'});
 assert.equal(Number(head.headers.get('content-length')),size);
 assert.equal(await head.text(),'');
 const headers={'If-None-Match':'W/'+tag};
 assert.equal((await fetch(url,{headers})).status,304);
 const health=await fetch(base+'/api/health',{headers});
 assert.equal(health.status,200);
 assert.equal(health.headers.get('cache-control'),'no-store');
});

import {validateRelease} from '../mvp/release.mjs';

test('release preflight checks configuration offline and keeps credentials out of its summary',()=>{
 const env={NODE_ENV:'production',INVITE_ONLY:'true',DATABASE_URL:'postgresql://demo:private@db.example.org/stage',PUBLIC_ORIGIN:'https://stage.example.org'};
 const result=validateRelease(env);
 assert.equal(result.checkout,'disabled');
 assert.equal(result.registration,'invitation');
 assert.ok(!JSON.stringify(result).includes('private'));
 for(const patch of [{NODE_ENV:'development'},{INVITE_ONLY:'yes'},{DATABASE_URL:'sqlite:file'},{RAZORPAY_KEY_ID:'rzp_live_abc'},{PUBLIC_ORIGIN:'https://example.org/path'}])
   assert.throws(()=>validateRelease({...env,...patch}));
});

test('proxy configuration requires a single address and HTTPS origin',()=>{
  for(const value of ['*','127.0.0.1,192.0.2.2','10.0.0.0/8'])
    assert.throws(()=>settings({TRUSTED_PROXY_IP:value,PUBLIC_ORIGIN:'https://example.org'}));
  assert.throws(()=>settings({TRUSTED_PROXY_IP:'127.0.0.1'}));
  assert.equal(settings({TRUSTED_PROXY_IP:'127.0.0.1',PUBLIC_ORIGIN:'https://example.org'}).trustedProxy,'127.0.0.1');
});

test('Render defaults to external binding only in production and honors HOST',()=>{
 const env={NODE_ENV:'production',DATABASE_URL:'postgres://db/test',RENDER_EXTERNAL_URL:'https://app.onrender.com'};
 assert.equal(settings(env).host,'0.0.0.0');
 assert.equal(settings({...env,HOST:'127.0.0.1'}).host,'127.0.0.1');
 assert.equal(settings({...env,NODE_ENV:'development'}).host,'127.0.0.1');
});

test('startup identifies failed stage without printing private configuration',async()=>{
 const {spawnSync}=await import('node:child_process');
 const run=spawnSync(process.execPath,['mvp/server.mjs'],{encoding:'utf8',env:{
   NODE_ENV:'production',RENDER_GIT_COMMIT:'abcdef12',DATABASE_URL:'postgres://private-value@db/test'
 }});
 assert.equal(run.status,1);
 const event=JSON.parse(run.stderr.trim());
 assert.equal(event.stage,'configuration');
 assert.equal(event.commit,'abcdef12');
 assert.equal(event.failed,true);
 assert.ok(event.elapsedMs>=0);
 assert.doesNotMatch(run.stdout+run.stderr,/private-value/);
});

import {monitor} from '../audit/monitor.mjs';
import {spawnSync} from 'node:child_process';

test('Render beta blocks open registration and checkout before database startup',()=>{
 const env={NODE_ENV:'production',RENDER_EXTERNAL_URL:'https://app.onrender.com',DATABASE_URL:'postgres://db/test'};
 assert.equal(validateRelease({...env,INVITE_ONLY:'true'}).registration,'invitation');
 for(const patch of [{},{INVITE_ONLY:'false'},{INVITE_ONLY:'true',RAZORPAY_KEY_ID:'rzp_test_demo',RAZORPAY_KEY_SECRET:'secret',RAZORPAY_WEBHOOK_SECRET:'hook'}]){
   const config={...env,...patch};
   assert.throws(()=>validateRelease(config),/INVITE_ONLY|checkout/);
   const run=spawnSync(process.execPath,['mvp/server.mjs'],{env:config,encoding:'utf8',timeout:5000});
   assert.equal(run.status,1);
   assert.equal(JSON.parse(run.stderr.trim()).stage,'configuration');
 }
});

test('monitor verifies the real app and distinguishes database failure from process failure',async t=>{
 let down=false;
 const server=createServer(handler(()=>{if(down)throw Error('offline')})).listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await once(server,'listening');
 const probe=()=>monitor('https://example.org',(url,options)=>fetch('http://127.0.0.1:'+server.address().port+new URL(url).pathname,options));
 assert.ok((await probe()).every(check=>check.ok));
 down=true;
 assert.deepEqual((await probe()).map(check=>check.status),[200,200,503]);
});

test('monitor reports all failures independently without exposing response bodies',async()=>{
 const results=await monitor('https://example.org',async url=>{
   if(url.endsWith('/'))return new Response('private',{status:502,headers:{'cf-ray':'trace-id'}});
   if(url.endsWith('health'))return Response.json({status:'bad'});
   throw new DOMException('private','TimeoutError');
 });
 assert.equal(results[0].requestId,'trace-id');
 assert.deepEqual(results.map(r=>r.failure),['http','content','timeout']);
 assert.doesNotMatch(JSON.stringify(results),/private/);
 await assert.rejects(monitor('https://example.org/path'));
});

test('staging rejects stale and missing revisions even when all routes return 200',async t=>{
 const revision='ab'.repeat(20);
 const server=createServer(handler(()=>{}, {revision})).listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await once(server,'listening');
 const request=(url,options)=>fetch('http://127.0.0.1:'+server.address().port+new URL(url).pathname,options);
 const origin='https://example.org';
 assert.ok((await monitor(origin,request,5000,revision)).every(r=>r.ok));
 const stale=await monitor(origin,request,5000,'cd'.repeat(20));
 assert.deepEqual(stale.map(r=>r.failure),[undefined,'revision','revision']);
 const missing=await monitor(origin,async()=>Response.json({status:'ok'}),5000,revision);
 assert.equal(missing[1].failure,'revision');
});
