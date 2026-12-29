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
