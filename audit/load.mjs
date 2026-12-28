import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {handler} from '../mvp/server.mjs';

const [users=12,rounds=8]=process.argv.slice(2).map(Number);
assert.ok([users,rounds].every(n=>Number.isInteger(n)&&n>=1&&n<=100));
const db=await database(':memory:');
const api=service(db);
const server=createServer(handler(api)).listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/api/';
const samples=new Map();
async function student(i){
 const {session}=await api('POST','/register',{email:'load'+i+'@example.org',password:'Synthetic-only-123'},undefined,'fixture'+i);
 async function request(name,path,method='GET',body){
   const start=performance.now();
   const res=await fetch(base+path,{method,headers:{cookie:'prepjk='+session,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
   const data=await res.json();
   assert.equal(res.status,200,name+' '+JSON.stringify(data.error));
   if(!samples.has(name))samples.set(name,[]);
   samples.get(name).push(performance.now()-start);
   return data;
 }
 return async()=>{
   const dashboard=await request('dashboard','dashboard');
   const a=await request('start','attempts','POST',{testId:dashboard.tests.find(t=>t.sample).id});
   const path='attempts/'+a.id;
   const saved=await request('save',path,'PUT',{seq:a.seq,index:0,review:[],responses:{[a.questions[0].id]:0}});
   assert.equal(saved.responses[a.questions[0].id],0);
   const result=await request('submit',path+'/submit','POST',{seq:saved.seq});
   assert.equal(result.result.rows[0].chosen,0);
   await request('progress','progress');
 };
}
try{
 const clients=[];
 for(let i=0;i<users;i++)clients.push(await student(i));
 await Promise.all(clients.map(run=>run()));
 samples.clear();
 const start=performance.now();
 await Promise.all(clients.map(async run=>{for(let i=0;i<rounds;i++)await run();}));
 const elapsed=performance.now()-start;
 console.log({users,rounds,requests:users*rounds*5,rps:Math.round(users*rounds*5000/elapsed)});
 for(const [name,times] of samples){
   times.sort((a,b)=>a-b);
   const quantile=p=>times[Math.ceil(times.length*p)-1].toFixed(1);
   console.log(name,'p50',quantile(.5),'p95',quantile(.95),'ms');
 }
}finally{
 server.close();
 await once(server,'close');
 db.close();
}
