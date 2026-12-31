import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkAvailability,report} from '../audit/availability.mjs';

const ok=()=>['/','/api/health','/api/ready'].map(path=>({path,status:200,ok:true,elapsedMs:35,revision:'a'.repeat(40)}));
const broken=()=>ok().map(c=>c.path==='/api/ready'?{...c,ok:false,status:503,failure:'http',requestId:'id-1\n::error::fake'}:c);
const now=async ms=>assert.equal(ms,15000);

test('healthy and slow samples do not retry',async()=>{
 for(const [elapsed,state] of [[9999,'healthy'],[10000,'slow']]){
   const checks=ok();
   checks[0].elapsedMs=elapsed;
   const r=await checkAvailability(async()=>checks,assert.fail);
   assert.equal(r.state,state);
   assert.equal(report(r).exitCode,0);
   assert.equal(Boolean(report(r).alert),state==='slow');
 }
});

test('first failure remains visible after successful retry',async()=>{
 const inputs=[broken(),ok()];
 const r=await checkAvailability(async()=>inputs.shift(),now);
 assert.equal(r.state,'recovered');
 const out=report(r);
 assert.match(out.alert,/^::warning.*ready 503/);
 assert.doesNotMatch(out.summary,/::error/);
 assert.equal(out.exitCode,0);
 assert.equal(r.samples.length,2);
});

test('persistent database outage raises a failing workflow annotation',async()=>{
 const r=await checkAvailability(broken,now);
 assert.equal(r.samples.length,2);
 assert.equal(report(r).exitCode,1);
 assert.match(report(r).alert,/^::error.*ready 503/);
});

test('missing routes or stale mixed builds cannot produce a healthy sample',async()=>{
 for(const revision of [null,'b'.repeat(40)]){
   const checks=ok();
   checks[1].revision=revision;
   assert.equal((await checkAvailability(()=>checks,now)).state,'failed');
 }
 assert.equal((await checkAvailability(()=>ok().slice(1),now)).state,'failed');
});
