import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseCSV} from '../mvp/csv.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const header=(await readFile(new URL('../mvp/question-template.csv',import.meta.url),'utf8')).trim();
const row='Math,Sum,"Add 1, 2 and 3",4,5,6,7,c,"The ""sum"" is\n6.",Original';
const file=(...rows)=>[header,...rows].join('\r\n');
async function setup(t,role='author'){
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  const email='tester@example.org';
  const {session}=await api('POST','/register',{email,password:'local test sample'});
  const assign=role=>db.run('UPDATE users SET role=? WHERE email=?',role,email);
  await assign(role);
  const send=async(csv,action='preview')=>(await api('POST','/bank/csv',{action,csv},session)).data;
  const list=async()=>(await api('GET','/bank',{},session)).data.items;
  return {send,list,db,assign};
}

test('template, quoted commas, escaped quotes, BOM, CRLF and multiline cells',async t=>{
  const {send,list,db}=await setup(t);
  const csv='\uFEFF'+file(row);
  const preview=await send(csv);
  assert.equal(preview.errors,0);
  assert.equal(preview.rows[0].question.explanation,'The "sum" is\n6.');
  assert.equal(preview.rows[0].question.correct,2);
  assert.deepEqual(await list(),[]);
  assert.equal((await send(csv,'import')).imported,1);
  const [item]=await list();
  assert.equal(item.status,'draft');
  assert.deepEqual(item.question,preview.rows[0].question);
  assert.equal((await db.one('SELECT event FROM question_versions')).event,'import');
  assert.equal((await send(csv)).errors,1);
  await assert.rejects(send(csv,'import'),{status:409});
});
test('physical lines, duplicate prompts and invalid cells block the whole batch',async t=>{
  const {send,list}=await setup(t);
  const csv=file(row,row.replace('Add','ADD   '),row.replace(',c,',',E,'),row.replace('4,5','4,4'),'too,few');
  const {rows,errors}=await send(csv);
  assert.equal(errors,4);
  assert.equal(rows[1].line,4);
  assert.match(rows[1].error,/Repeats line 2/);
  await assert.rejects(send(csv,'import'),{status:409});
  assert.deepEqual(await list(),[]);
});
test('malformed and oversized files rejected',()=>{
  for(const csv of ['bad header',header,file('"unclosed'),file('"bad"x'),file(...Array(151).fill(row)),file('a'.repeat(524288))]){
    assert.throws(()=>parseCSV(csv),{status:400});
  }
  assert.equal(parseCSV(file(...Array(150).fill(row))).length,150);
});
test('only authors and admins can preview or import',async t=>{
  const {send,assign}=await setup(t);
  for(const role of ['student','reviewer']){
    await assign(role);
    for(const action of ['preview','import'])await assert.rejects(send(file(row),action),{status:403});
  }
  await assign('admin');
  const results=await Promise.allSettled([send(file(row),'import'),send(file(row),'import')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('database failure on second insert rolls back the first',async t=>{
  const {send,list,db}=await setup(t);
  await db.run("CREATE TRIGGER fail_second BEFORE INSERT ON question_versions WHEN (SELECT count(*) FROM question_versions)>0 BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  const csv=file(row,row.replace('Add','Sum'));
  await assert.rejects(send(csv,'import'),/test rollback/);
  assert.deepEqual(await list(),[]);
  await db.run('DROP TRIGGER fail_second');
  assert.equal((await send(csv,'import')).imported,2);
});
test('HTTP template and 150-row upload beyond the normal request limit',async t=>{
  const {createServer}=await import('node:http');
  const {handler}=await import('../mvp/server.mjs');
  const {db,list}=await setup(t,'admin');
  const server=createServer(handler(service(db)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.close();server.closeAllConnections();});
  const origin='http://127.0.0.1:'+server.address().port;
  const template=await fetch(origin+'/question-template.csv');
  assert.match(template.headers.get('content-type'),/text\/csv/);
  assert.equal((await template.text()).trim(),header);
  assert.equal((await fetch(origin+'/csv-ui.mjs')).status,200);
  const headers={'Content-Type':'application/json',origin};
  const post=(url,data)=>fetch(origin+url,{method:'POST',headers,body:JSON.stringify(data)});
  const auth=await post('/api/login',{email:'tester@example.org',password:'local test sample'});
  headers.cookie=auth.headers.get('set-cookie').split(';')[0];
  const csv=file(...Array.from({length:150},(_,i)=>row.replace('Add','Item '+i+' Add').replace('Original','X'.repeat(250))));
  assert.ok(csv.length>32768);
  const preview=await post('/api/bank/csv',{action:'preview',csv});
  assert.equal((await preview.json()).errors,0);
  const result=await post('/api/bank/csv',{action:'import',csv});
  assert.equal((await result.json()).imported,150);
  assert.equal((await list()).length,150);
});
