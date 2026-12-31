import {appendFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {monitor} from './monitor.mjs';

const origin='https://prepjk.onrender.com';
const paths=['/','/api/health','/api/ready'];
const clean=value=>String(value??'').replace(/[^a-zA-Z0-9.-]/g,'').slice(0,80);

export async function checkAvailability(probe=()=>monitor(origin,fetch,45000),wait=delay){
 const samples=[];
 for(let attempt=1;attempt<=2;attempt++){
   const at=new Date().toISOString();
   const checks=await probe();
   const valid=paths.every(path=>checks.some(c=>c.path===path&&c.ok===true));
   const revisions=checks.filter(c=>c.path!=='/').map(c=>c.revision);
   const consistent=revisions.length===2&&/^[a-f0-9]{40}$/i.test(revisions[0])&&revisions[0]===revisions[1];
   samples.push({at,checks,consistent});
   if(valid&&consistent){
     const slow=checks.some(c=>c.elapsedMs>=10000);
     return {state:attempt===2?'recovered':slow?'slow':'healthy',samples};
   }
   if(attempt===1)await wait(15000);
 }
 return {state:'failed',samples};
}

export function report({state,samples}){
 const lines=['## PrepJK availability — '+state,'','UTC | Route | HTTP | Time (ms) | Result | Request ID | Revision',
   '---|---|---|---|---|---|---'];
 const failures=new Set();
 for(const {at,checks,consistent} of samples){
   for(const c of checks){
     const path=paths.includes(c.path)?c.path:'unknown';
     lines.push([at,path,c.status??'-',c.elapsedMs,c.ok?'ok':clean(c.failure),clean(c.requestId),clean(c.revision)].join(' | '));
     if(!c.ok)failures.add(path+' '+(c.status??clean(c.failure)));
   }
   if(!consistent)failures.add('missing or inconsistent API build');
 }
 const alert=state==='healthy'?null:
   '::'+(state==='failed'?'error':'warning')+' title=PrepJK '+state+'::'+
   ([...failures].join(', ')||'Response took at least 10 seconds');
 return {summary:lines.join('\n')+'\n',alert,exitCode:state==='failed'?1:0};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await checkAvailability();
 const {summary,alert,exitCode}=report(result);
 console.log(summary);
 if(alert)console.log(alert);
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary);
 process.exitCode=exitCode;
}
