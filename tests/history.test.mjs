import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {startAttempt,submit,evaluate} from '../src/engine.mjs';
import {tests} from '../src/questions.mjs';

test('practice and progress share only unchanged completed attempts belonging to the student',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const loads=[];
  const api=service({...db,all(sql,...args){
    const rows=db.all(sql,...args);
    if(sql.includes('FROM attempts WHERE owner'))loads.push(rows.filter(r=>r.state!==null).length);
    return rows;
  }},()=>86400100);
  const register=async email=>(await api('POST','/register',{email,password:'local testing only'})).session;
  const token=await register('one@example.org');
  const {id}=db.one('SELECT id FROM users');
  const other=await register('two@example.org');
  const get=async (route,session=token)=>(await api('GET',route,{},session)).data;
  const a=submit(startAttempt(tests[0],1),2);
  const q=a.snapshot.questions[0];
  a.responses[q.id]=(q.correct+1)%q.options.length;
  a.result=evaluate(a.snapshot,a);
  db.run('INSERT INTO attempts VALUES (?,?,?,?,0)','first',id,1,JSON.stringify(a));
  assert.equal((await get('/progress')).missed.length,1);
  assert.equal((await get('/practice')).due,1);
  assert.equal((await get('/progress',other)).trend.length,0);
  assert.equal((await get('/practice',other)).due,0);
  a.responses[q.id]=q.correct;
  a.result=evaluate(a.snapshot,a);
  db.run('UPDATE attempts SET seq=seq+1,state=? WHERE id=?',JSON.stringify(a),'first');
  assert.equal((await get('/progress')).total.correct,1);
  assert.equal((await get('/progress')).missed.length,0);
  db.run('DELETE FROM attempts WHERE id=?','first');
  assert.equal((await get('/practice')).due,0);
  assert.deepEqual(loads,[1,0,0,0,1,0,0]);
});
