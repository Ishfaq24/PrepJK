import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {handler} from '../mvp/server.mjs';

const ci=process.argv.includes('--ci-container');
const restart=process.argv.includes('--after-restart');
const external=process.argv.includes('--remote');
let db,server;
try{
  let base;
  if(ci)base='http://127.0.0.1:3100';
  else if(external){
    const url=new URL(process.env.SMOKE_ORIGIN);
    assert.equal(url.protocol,'https:');
    assert.equal(url.origin,process.env.SMOKE_ORIGIN);
    base=url.origin;
  }else{
    db=await database(':memory:');
    server=createServer(handler(service(db),{production:true,log:null,publicOrigin:'https://preview.example.org'})).listen(0,'127.0.0.1');
    await once(server,'listening');
    base='http://127.0.0.1:'+server.address().port;
  }
  let cookie='';
  async function get(path,status=200,body,method=body?'POST':'GET'){
    const r=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});
    assert.equal(r.status,status,path+' returned '+r.status);
    return r;
  }
  for(const [path,status] of [['health','ok'],['ready','ready']])
    assert.equal((await (await get('/api/'+path)).json()).status,status);
  assert.match(await (await get('/')).text(),/student.mjs/);
  for(const path of ['/student.mjs','/course-ui.mjs','/design.css','/styles.css']){
    const res=await get(path);
    assert.ok((await res.text()).length>100);
  }
  await get('/api/dashboard',401);
  if(!external){
    const post=async(path,body,method)=>(await get('/api/'+path,200,body,method)).json();
    const id=ci?'container-smoke':randomUUID();
    const reg=await get(restart?'/api/login':'/api/register',200,{email:id+'@example.org',password:ci?'Disposable-check-12345':randomUUID()});
    const header=reg.headers.get('set-cookie');
    assert.match(header,/; Secure/);
    cookie=header.split(';')[0];
    const dashboard=await post('dashboard');
    if(restart){
      assert.equal(dashboard.total,1);
      const original=await post('attempts/'+dashboard.history[0].id);
      assert.equal(original.result.rows[0].chosen,0);
    }
    const a=await post('attempts',{testId:dashboard.tests.find(t=>t.sample).id});
    const path='attempts/'+a.id;
    const saved=await post(path,{index:0,seq:a.seq,responses:{[a.questions[0].id]:0},review:[]},'PUT');
    const done=await post(path+'/submit',{seq:saved.seq});
    assert.equal(done.result.rows[0].chosen,0);
    assert.equal((await post('rankings/'+a.id)).total>=1,true);
    for(const route of ['progress','notifications','courses','billing'])await post(route);
    await post('logout',{});
    await get('/api/dashboard',401);
  }
  console.log('Release smoke passed',external?'read-only HTTPS':ci?'CI container':'temporary SQLite');
}finally{
  if(server){server.close();server.closeAllConnections();}
  await db?.close();
}
