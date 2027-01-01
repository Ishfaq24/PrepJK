import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {handler} from '../mvp/server.mjs';
import {withCluster} from './local-cluster.mjs';

const users=100,rounds=3;
const metrics=new Map();
function record(key,value){
 if(!metrics.has(key))metrics.set(key,[]);
 metrics.get(key).push(value);
}
function observe(sql,wait,time){
 record('pool wait',wait);
 record('query',time);
 record('SQL '+sql.trim().replace(/\s+/g,' ').slice(0,55),time);
}
function percentile(times,p){
 return times.toSorted((a,b)=>a-b)[Math.ceil(times.length*p)-1];
}
async function paper(db,api){
 async function staff(role){
   const email=role+'@example.org';
   const {session}=await api('POST','/register',{email,password:'Synthetic-only-123'});
   await db.run('UPDATE users SET role=? WHERE email=?',role,email);
   return async(path,body)=>(await api('POST',path,body,session)).data;
 }
 const admin=await staff('admin'),reviewer=await staff('reviewer'),ids=[];
 for(let i=1;i<=120;i++){
   const item=await admin('/bank',{question:{subject:'Section '+Math.ceil(i/30),topic:'Addition',prompt:i+' + 1?',options:[i,i+1,i+2,i+3].map(String),correct:1,explanation:'Add one.',source:'Synthetic'}});
   await admin('/bank/'+item.id,{action:'submit',revision:1});
   await reviewer('/bank/'+item.id,{action:'approve',revision:2,rights:'Original test fixture'});
   ids.push(item.id);
 }
 const mock=await admin('/mocks',{action:'save',title:'Load simulation',fullLength:true,marks:1,penalty:0.25,minutes:120,ids});
 await admin('/mocks/'+mock.id,{action:'publish',revision:1});
 return mock.id;
}

await withCluster(async url=>{
 const db=await database(null,url,observe);
 const api=service(db);
 const server=createServer(handler(api)).listen(0,'127.0.0.1');
 try{
   await once(server,'listening');
   const base='http://127.0.0.1:'+server.address().port+'/api/';
   const testId=await paper(db,api);
   const clients=[];
   for(let i=0;i<users;i++){
     const {session}=await api('POST','/register',{email:'load'+i+'@example.org',password:'Synthetic-only-123'},undefined,'fixture'+i);
     clients.push(async(name,path,method='GET',body)=>{
       const start=performance.now();
       const res=await fetch(base+path,{method,headers:{cookie:'prepjk='+session,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
       const data=await res.json();
       assert.equal(res.status,200,name+' '+data.error);
       record(name,performance.now()-start);
       return data;
     });
   }
   console.log('100 students, 120 questions, 1 warmup and 3 measured rounds');
   for(let round=0;round<=rounds;round++){
     if(round===1)metrics.clear();
     const attempts=await Promise.all(clients.map(async request=>{
       const dashboard=await request('dashboard','dashboard');
       const {revision}=dashboard.tests.find(t=>t.id===testId);
       const a=await request('start','attempts','POST',{testId,revision});
       assert.equal(a.questions.length,120);
       const responses=Object.fromEntries(a.questions.map(({id},i)=>[id,i<100?1:0]));
       const path='attempts/'+a.id;
       const saved=await request('save',path,'PUT',{seq:a.seq,index:119,review:[],responses});
       assert.deepEqual(saved.responses,responses);
       return {request,path,seq:saved.seq};
     }));
     // No client submits until all 100 saves have been acknowledged.
     await Promise.all(attempts.map(async({request,path,seq})=>{
       const result=await request('submit',path+'/submit','POST',{seq});
       assert.equal(result.result.score,95);
       assert.equal(result.seq,seq+1);
       assert.equal(result.result.correct,100);
       assert.equal(result.result.incorrect,20);
     }));
     await Promise.all(clients.map(request=>request('progress','progress')));
     console.log('Completed round',round);
   }
   for(const key of ['dashboard','start','save','submit','progress'])
     assert.equal(metrics.get(key).length,users*rounds);
   const slow=[...metrics.keys()].filter(k=>k.startsWith('SQL ')).sort((a,b)=>percentile(metrics.get(b),.95)-percentile(metrics.get(a),.95));
   for(const key of ['dashboard','start','save','submit','progress','pool wait','query',...slow.slice(0,4)]){
     const times=metrics.get(key);
     console.log(key,times.length,'p50/p95/p99 ms',...[.5,.95,.99].map(p=>percentile(times,p).toFixed(2)));
   }
   const row=await db.one("SELECT count(*) AS n FROM attempts WHERE state::jsonb->>'submittedAt' IS NOT NULL AND state::jsonb->'result'->>'score'='95'");
   assert.equal(Number(row.n),users*(rounds+1));
   if(process.argv.includes('--restore')){
     const {drill}=await import('./pg-drill.mjs');
     await drill(url,api);
     return;
   }
   assert.ok(percentile(metrics.get('save'),.95)<500,'Save p95 exceeded target');
   assert.ok(percentile(metrics.get('submit'),.95)<2000,'Submit p95 exceeded target');
 }finally{
   server.close();
   await once(server,'close');
   await db.close();
 }
});
