import {testGateway,webhook} from './billing.mjs';
import {isIP} from 'node:net';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {latest} from './migrations.mjs';
import {database} from './database.mjs';
import {service} from './service.mjs';

import {pathToFileURL} from 'node:url';
const assets=new Map([['/course-ui.mjs',['course-ui.mjs','text/javascript']],['/',['index.html','text/html']],['/offline.mjs',['offline.mjs','text/javascript']],['/student.mjs',['student.mjs','text/javascript']],['/exam-ui.mjs',['exam-ui.mjs','text/javascript']],['/planner.mjs',['planner.mjs','text/javascript']],['/difficulty-template.csv',['difficulty-template.csv','text/csv']],['/mock-ui.mjs',['mock-ui.mjs','text/javascript']],['/bank-ui.mjs',['bank-ui.mjs','text/javascript']],['/formats.mjs',['formats.mjs','text/javascript']],['/advanced-examples.csv',['advanced-examples.csv','text/csv']],['/advanced-template.csv',['advanced-template.csv','text/csv']],['/question-template.csv',['question-template.csv','text/csv']],['/csv-ui.mjs',['csv-ui.mjs','text/javascript']],['/progress-ui.mjs',['progress-ui.mjs','text/javascript']],['/account-ui.mjs',['account-ui.mjs','text/javascript']],['/reports-ui.mjs',['reports-ui.mjs','text/javascript']],['/admin-ui.mjs',['admin-ui.mjs','text/javascript']],['/admin.css',['admin.css','text/css']],['/theme.mjs',['theme.mjs','text/javascript']],['/chart.mjs',['chart.mjs','text/javascript']],['/design.css',['design.css','text/css']],['/events-ui.mjs',['events-ui.mjs','text/javascript']],['/practice-ui.mjs',['practice-ui.mjs','text/javascript']],['/bank.css',['bank.css','text/css']],['/styles.css',['../public/styles.css','text/css']]]);
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';

function validateOrigin(publicOrigin){
 if(publicOrigin){
   const url=new URL(publicOrigin);
   if(url.protocol!=='https:'||url.origin!==publicOrigin)throw Error('PUBLIC_ORIGIN must be an HTTPS origin without a path or trailing slash.');
 }
}

function address(value){
 if(typeof value!=='string'||value.includes('%'))return '';
 if(isIP(value)===4)return value;
 if(isIP(value)===6)return new URL('http://['+value+']/').hostname;
 return '';
}

export function registrationPolicy(env){
 const value=env.INVITE_ONLY;
 if(value===undefined && env.NODE_ENV!=='production')return false;
 if(!['true','false'].includes(value))throw Error('Set INVITE_ONLY explicitly to true or false.');
 if(env.NODE_ENV==='production' && (env.RENDER_EXTERNAL_URL||env.RENDER==='true')){
   if(value!=='true')throw Error('Render beta requires INVITE_ONLY=true.');
   if(testGateway(env))throw Error('Render beta requires disabled checkout.');
 }
 return value==='true';
}

export function settings(env){
 const production=env.NODE_ENV==='production';
 const publicOrigin=env.PUBLIC_ORIGIN||(production?env.RENDER_EXTERNAL_URL:undefined);
 const port=Number(env.PORT||3100);
 const host=env.HOST||(production&&env.RENDER_EXTERNAL_URL?'0.0.0.0':'127.0.0.1');
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 if(!['127.0.0.1','0.0.0.0'].includes(host))throw Error('Invalid HOST');
 if((production||host==='0.0.0.0')&&(!publicOrigin||!env.DATABASE_URL?.trim()))
   throw Error('Production and external binding require PUBLIC_ORIGIN and DATABASE_URL');
 validateOrigin(publicOrigin);
 const trustedProxy=env.TRUSTED_PROXY_IP||'';
 if(trustedProxy&&(!address(trustedProxy)||!publicOrigin))
   throw Error('TRUSTED_PROXY_IP requires a single IP address and an HTTPS PUBLIC_ORIGIN.');
 return {port,host,production,publicOrigin,trustedProxy};
}

const monitoredRoutes=new Set(['health','ready','login','register','reset','logout','logout-all',
 'password','recovery','dashboard','notifications','beta','rankings','progress','practice','attempts','admin','bank','mocks','profile']);
function observe(req,res,log){
 const start=performance.now();
 const id=randomUUID();
 const route=req.url.split(/[/?]/,4)[2];
 res.setHeader('X-Request-Id',id);
 res.once('close',()=>{
   const event={time:new Date().toISOString(),id,route:monitoredRoutes.has(route)?route:'other',
     status:res.writableFinished?res.statusCode:499,ms:Math.round(performance.now()-start)};
   try{log(event);}catch{ /* A failed log sink must not interrupt requests. */ }
 });
}

export function handler(api,{revision="",publicOrigin='',readyTimeout=3000,production=false,onWebhook=null,trustedProxy='',
 log=production?event=>console.log(JSON.stringify(event)):null}={}){
 validateOrigin(publicOrigin);
 const proxy=address(trustedProxy);
 const cache=new Map();
 async function load(asset){
   const file=await readFile(new URL(asset[0],import.meta.url));
   const tag='"'+createHash('sha256').update(file).digest('hex')+'"';
   return {file,tag};
 }
 let probe,probeStarted;
 function readiness(){
   // Share a single outstanding probe, even if the HTTP deadline expires.
   // Retire stuck probes after a grace period. Late replies cannot clear a newer probe.
   if(!probe||performance.now()-probeStarted>=readyTimeout*4){
     probeStarted=performance.now();
     const current=Promise.resolve().then(()=>api('GET','/ready')).finally(()=>{
       if(probe===current)probe=undefined;
     });
     probe=current;
   }
   let timer;
   return Promise.race([probe,new Promise((_,reject)=>{timer=setTimeout(reject,readyTimeout);})])
     .finally(()=>clearTimeout(timer));
 }
 return async(req,res)=>{
  if(log && req.url.startsWith('/api/'))observe(req,res,log);
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const fail=(status,error)=>res.writeHead(status).end(JSON.stringify({error}));
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
  res.setHeader('Content-Type','application/json');
  try{
    if(req.url==='/api/health'||req.url==='/api/ready'){
      if(/^[a-f0-9]{40}$/i.test(revision))res.setHeader('X-PrepJK-Revision',revision);
      if(req.method!=='GET')return fail(405,'Use GET.');
      if(req.url==='/api/health')return res.end(JSON.stringify({status:'ok'}));
      try{await readiness();}catch{return fail(503,'Database unavailable.');}
      return res.end(JSON.stringify({status:'ready'}));
    }
    const asset=assets.get(req.url);
    if(asset && ['GET','HEAD'].includes(req.method)){
      if(production&&!cache.has(asset))
        cache.set(asset,load(asset).catch(error=>{cache.delete(asset);throw error;}));
      const {file,tag}=await (production?cache.get(asset):load(asset));
      res.setHeader('Content-Type',asset[1]+'; charset=utf-8');
      res.setHeader('Cache-Control','public, no-cache');
      res.setHeader('ETag',tag);
      const tags=req.headers['if-none-match']?.split(',')||[];
      if(tags.some(t=>['*',tag].includes(t.trim().replace(/^W\//,''))))
        return res.writeHead(304).end();
      res.setHeader('Content-Length',file.length);
      return res.end(req.method==='HEAD'?undefined:file);
    }
    if(!req.url.startsWith('/api/'))return fail(404,'Unknown endpoint.');
    let body={};
    if(req.method!=='GET'){
      const origin=publicOrigin||'http://'+req.headers.host;
      if(req.headers.origin&&req.headers.origin!==origin)return fail(403,'Origin rejected.');
      if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')
        return fail(415,'Send application/json.');
      const limit=req.url==='/api/bank/csv'?1100000:req.url==='/api/courses'?262144:
        /^\/api\/mocks(?:\/[a-f0-9-]+)?$/.test(req.url)?262144:32768;
      if(Number(req.headers['content-length'])>limit)return fail(413,'Request too large.');
      const chunks=[];
      let bytes=0;
      for await(const chunk of req){
        bytes+=Buffer.byteLength(chunk);
        if(bytes>limit)return fail(413,'Request too large.');
        chunks.push(typeof chunk==='string'?Buffer.from(chunk):chunk);
      }
      const raw=Buffer.concat(chunks);
      if(req.url==='/api/billing/webhook'){
        if(req.method!=='POST'||!onWebhook)return fail(404,'Unavailable.');
        return res.end(JSON.stringify(await onWebhook(raw,req.headers['x-razorpay-signature'])));
      }
      try{body=JSON.parse(raw);}catch{return fail(400,'Invalid JSON.');}
    }
    const token=req.headers.cookie?.match(/(?:^|; *)prepjk=([a-f0-9]{64})(?:;|$)/)?.[1];
    // Only the explicitly configured immediate peer may supply one overwritten client address.
    const peer=req.socket.remoteAddress;
    const client=proxy&&address(peer)===proxy?address(req.headers['x-real-ip']):'';
    const {data,session}=await api(req.method,req.url.slice(4),body,token,client||peer);
    if(session!==undefined)res.setHeader('Set-Cookie','prepjk='+session+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+(session?86400:0)+(publicOrigin?'; Secure':''));
    res.end(JSON.stringify(data));
  }catch(e){
    if(e?.status===429)res.setHeader('Retry-After',String(e.retryAfter||60));
    if(Number.isInteger(e?.status)&&e.status>=400&&e.status<500)return fail(e.status,e.message);
    if(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','08006','08001','57P01','57P03','53300'].includes(e?.code)){
      res.setHeader('Retry-After','5');
      return fail(503,'Service temporarily unavailable. Please retry.');
    }
    return fail(500,'Server error');
  }
 };
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 let db;
 const started=performance.now();
 const revision=process.env.RENDER_GIT_COMMIT||process.env.GIT_SHA||'';
 let stage='configuration';
 function report(next,error){
   stage=next;
   const event={event:'startup',stage,schema:latest,commit:/^[a-f0-9]{7,40}$/i.test(revision)?revision:'unknown',elapsedMs:Math.round(performance.now()-started)};
   if(error)console.error(JSON.stringify({...event,failed:true,code:/^[A-Z0-9_]{2,32}$/.test(error.code)?error.code:'UNKNOWN'}));
   else console.log(JSON.stringify(event));
 }
 report(stage);
 try{
   const config=settings(process.env);
   const gateway=testGateway(process.env);
   const inviteOnly=registrationPolicy(process.env);
   report('database_and_migrations');
   db=await database(undefined,process.env.DATABASE_URL);
   const onWebhook=gateway?(raw,sig)=>webhook(db,gateway,raw,sig,Date.now()):null;
   const server=createServer(handler(service(db,Date.now,{gateway,inviteOnly}),{...config,onWebhook,revision}));
   report('bind');
   server.listen(config.port,config.host);
   await once(server,'listening');
   report('listening');
   console.log('Student MVP listening on '+config.host+':'+config.port);
   let closing=false;
   function shutdown(){
     if(closing)return;
     closing=true;
     const deadline=setTimeout(()=>process.exit(1),30000);
     server.close(async()=>{
       try{await db.close();}
       catch{console.error('Database shutdown failed');process.exitCode=1;}
       finally{clearTimeout(deadline);}
     });
   }
   process.once('SIGTERM',shutdown);
   process.once('SIGINT',shutdown);
 }catch(error){
   report(stage,error);
   if(process.env.NODE_ENV!=='production')console.error(error.message);
   await db?.close();
   process.exitCode=1;
 }
}
