import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateFormat,renderContext} from '../mvp/formats.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const cases=[
  ['statements','First\nSecond\nThird\nFourth','<ol>'],
  ['assertion_reason','A claim\nAn explanation','Reason (R)'],
  ['matching','Alpha | Second\nBeta | First','<table>'],
  ['chronology','Event B\nEvent C\nEvent A','<ol>'],
  ['passage','First paragraph.\n\nSecond paragraph.','Second paragraph.'],
  ['correct_incorrect','One\nTwo','Correct or incorrect']
];
test('advanced formats render structured, escaped content and leave legacy items unchanged',()=>{
  assert.deepEqual(validateFormat({}),{});
  assert.equal(renderContext({}),'');
  for(const [format,context,marker] of cases){
    const q=validateFormat({format,context});
    assert.equal(q.responseType,'single');
    assert.ok(renderContext(q).includes(marker));
  }
  assert.match(renderContext({format:'passage',context:'<script>'}),/&lt;script&gt;/);
});
test('reject invalid response types, unsupported formats and malformed context',()=>{
  for(const [format,context] of [['constructor','a'],['matching','A|X\nB|X'],['matching','A\nB'],
    ['assertion_reason','A'],['chronology','A\nB'],['statements','A\nA'],['passage','  '],
    ['correct_incorrect','A\n\nB'],['single','text']]){
    assert.throws(()=>validateFormat({format,context}),{status:400});
  }
  assert.throws(()=>validateFormat({responseType:'multiple'}),{status:400});
});

test('advanced CSV imports distinct contexts, publishes, resumes, grades and revises all six types',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  async function account(role){
    const email=role+'@example.org';
    const {session}=await api('POST','/register',{email,password:'advanced testing only'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  }
  const admin=await account('admin'),reviewer=await account('reviewer'),student=await account('student');
  const header=(await readFile(new URL('../mvp/advanced-template.csv',import.meta.url),'utf8')).trim();
  const line=(format,context)=>`Test,Topic,Pick one,A,B,C,D,B,Private explanation,Private source,${format},"${context}"`;
  const csv=[header,...cases.map(([f,c])=>line(f,c)),line('passage','A different passage.')].join('\n');
  const preview=await admin('/bank/csv',{action:'preview',csv});
  assert.equal(preview.errors,0);
  assert.equal((await admin('/bank/csv',{action:'import',csv})).imported,7);
  const {items}=await admin('/bank');
  for(const {id} of items){
    await admin('/bank/'+id,{action:'submit',revision:1});
    await reviewer('/bank/'+id,{action:'approve',revision:2,reviewAnswer:items.find(i=>i.id===id).question.correct,rights:'Original test fixture'});
  }
  const draft=await admin('/mocks',{title:'Formats',minutes:10,marks:2,penalty:0.5,action:'save',ids:items.map(q=>q.id)});
  await admin('/mocks/'+draft.id,{action:'publish',revision:1});
  const a=await student('/attempts',{testId:draft.id,revision:2});
  const path='/attempts/'+a.id;
  const responses=Object.fromEntries(a.questions.map(q=>[q.id,q.format==='matching'?1:0]));
  await student(path,{responses,index:2,review:[],seq:0},'PUT');
  const resumed=await student(path);
  assert.doesNotMatch(JSON.stringify(resumed),/Private explanation|Private source|"correct":/);
  for(const [format,context] of cases){
    assert.ok(resumed.questions.some(q=>q.format===format&&q.context===context&&q.responseType==='single'));
  }
  const done=await student(path+'/submit',{seq:1});
  assert.equal(done.result.score,-1);
  assert.equal(done.result.correct,1);
  assert.equal(done.result.incorrect,6);
  assert.ok(done.result.rows.every(row=>row.q.context));
  const progress=await student('/progress');
  assert.equal(progress.missed.length,6);
  assert.ok(progress.missed.every(item=>item.q.context));
});
test('downloadable examples preview all six formats without errors',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  const {session}=await api('POST','/register',{email:'example@example.org',password:'practice example only'});
  await db.run("UPDATE users SET role='author'");
  const csv=await readFile(new URL('../mvp/advanced-examples.csv',import.meta.url),'utf8');
  const {data}=await api('POST','/bank/csv',{action:'preview',csv},session);
  assert.equal(data.errors,0);
  assert.deepEqual(data.rows.map(r=>r.question.format),cases.map(c=>c[0]));
});
