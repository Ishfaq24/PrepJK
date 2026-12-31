import {pathToFileURL} from 'node:url';

export async function monitor(origin,request=fetch,timeout=10000,expected=""){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin)throw Error('Expected a bare HTTPS origin');
 return Promise.all(['/', '/api/health', '/api/ready'].map(async path=>{
   const start=performance.now();
   const result={path,ok:false,status:null};
   try{
     const response=await request(origin+path,{signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store'});
     result.status=response.status;
     if(path!=='/')result.revision=response.headers.get('x-prepjk-revision');
     result.requestId=response.headers.get('cf-ray')||response.headers.get('x-request-id');
     if(response.status!==200){
       result.failure='http';
       await response.body?.cancel();
     }else{
       result.ok=path==='/'?(await response.text()).includes('src="/student.mjs"'):
         (await response.json())?.status===(path==='/api/health'?'ok':'ready');
       if(!result.ok)result.failure='content';
       else if(expected && path!=='/' && result.revision!==expected){
         result.ok=false;
         result.failure='revision';
       }
     }
   }catch(error){
     result.failure=error.name==='TimeoutError'?'timeout':error instanceof SyntaxError?'content':'network';
   }
   return {...result,elapsedMs:Math.round(performance.now()-start)};
 }));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
   const checks=await monitor(process.env.SMOKE_ORIGIN,fetch,10000,process.env.EXPECTED_REVISION);
   console.log(JSON.stringify({at:new Date().toISOString(),checks}));
   if(checks.some(check=>!check.ok))process.exitCode=1;
 }catch{
   console.error('Set SMOKE_ORIGIN to a bare HTTPS origin.');
   process.exitCode=2;
 }
}
