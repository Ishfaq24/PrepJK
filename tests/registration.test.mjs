import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {handler} from '../mvp/server.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

test('student form registers, opens dashboard, signs out and signs back in over HTTP',async t=>{
  const db=await database(':memory:');
  const server=createServer(handler(service(db)));
  server.listen(0,'127.0.0.1');
  t.after(()=>{server.close();server.closeAllConnections();db.close();delete globalThis.document;});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const request=globalThis.fetch;
  let cookie='';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    const response=await request(origin+path,{...options,headers:{...options.headers,origin,cookie}});
    const header=response.headers.get('set-cookie');
    if(header)cookie=header.split(';')[0];
    calls.push([path,response.status]);
    return response;
  });

  // Simulate only the DOM. The student module, HTTP server and SQLite are real.
  const listeners={},nav={},notice={};
  const email={value:'',validity:{valid:true},focus(){}};
  const password={value:'',focus(){}};
  const view={querySelector:()=>email};
  globalThis.document={
    querySelector:s=>({'#view':view,'[role=alert]':notice,nav})[s],
    addEventListener:(event,fn)=>{listeners[event]=fn;}
  };
  const click=(action,id)=>listeners.click({target:{closest:()=>({dataset:{do:action,id}})}});
  const submit=()=>listeners.submit({preventDefault(){},target:{
    dataset:{mode:view.innerHTML.match(/data-mode="(\w+)"/)[1]},elements:{email,password}
  }});
  async function idle(){
    for(let i=0;i<200&&view.inert;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(view.inert,false);
  }
  await import('../mvp/student.mjs');
  await idle();
  assert.match(view.innerHTML,/type="button"[^>]+data-do="auth" data-id="register"/);
  click('auth','register');
  assert.match(view.innerHTML,/Create your account/);
  await submit();
  assert.match(notice.textContent,/valid email/);
  email.value='Student@example.org';
  password.value='short';
  await submit();
  assert.match(notice.textContent,/12 to 256/);
  assert.equal(calls.length,1);
  password.value='sample password 2026';
  await submit();
  assert.deepEqual(calls.slice(-2),[['/api/register',200],['/api/dashboard',200]]);
  assert.match(view.innerHTML,/student@example.org/);
  click('logout');
  await idle();
  assert.equal((await request(origin+'/api/dashboard',{headers:{cookie}})).status,401);
  click('auth','register');
  email.value='student@example.org';
  await submit();
  assert.match(notice.textContent,/already registered/);
  const {id}=db.one('SELECT id FROM users');
  const state=JSON.stringify({snapshot:{title:'Timed test'},submittedAt:2,deadline:3,result:{score:1,max:2}});
  for(let i=1;i<=21;i++)db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',String(i),id,i,state);
  const older={remove(){this.removed=true;}},list={insertAdjacentHTML(where,html){this.html=html;}};
  view.querySelector=selector=>({'#older':older,'#attempt-list':list})[selector]??email;
  click('auth','login');
  assert.equal(email.value,'student@example.org');
  await submit();
  assert.deepEqual(calls.slice(-2),[['/api/login',200],['/api/dashboard',200]]);
  assert.match(view.innerHTML,/My practice/);
  assert.match(view.innerHTML,/Load older attempts/);
  assert.match(view.innerHTML,/<b>21<\/b> Completed/);
  await older.onclick();
  assert.match(list.html,/data-id="1"/);
  assert.equal(older.removed,true);
});
