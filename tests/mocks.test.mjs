import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db,()=>10000);
  async function account(role){
    const email=role+'@example.org';
    const {session}=await api('POST','/register',{email,password:'mock test credentials'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  }
  const admin=await account('admin'),reviewer=await account('reviewer'),student=await account('student');
  const question={subject:'Math',topic:'Addition',prompt:'2 + 2?',options:['3','4','5','6'],correct:1,explanation:'Two pairs make four.',source:'Fixture'};
  async function approve(prompt){
    const q=await admin('/bank',{question:{...question,prompt}});
    await admin('/bank/'+q.id,{action:'submit',revision:1});
    await reviewer('/bank/'+q.id,{action:'approve',revision:2,reviewAnswer:1,rights:'Original test fixture'});
    return q.id;
  }
  const id=await approve(question.prompt);
  const draft={action:'save',title:'Arithmetic',marks:2,penalty:0.5,minutes:7,ids:[id]};
  return {db,admin,reviewer,student,draft,question,approve};
}

test('only admins can compose mocks and publication checks approval again',async t=>{
  const {admin,student,reviewer,draft,question}=await setup(t);
  for(const call of [student,reviewer]){
    await assert.rejects(call('/mocks'),{status:403});
    await assert.rejects(call('/mocks',draft),{status:403});
  }
  const pending=await admin('/bank',{question});
  for(const change of [{ids:[pending.id]},{ids:[]},{ids:['missing']},{ids:[...draft.ids,...draft.ids]},
    {title:' '},{minutes:0},{minutes:2.2},{penalty:-1},{marks:0},{marks:0.123}]){
    await assert.rejects(admin('/mocks',{...draft,...change}),{status:400});
  }
  const m=await admin('/mocks',draft);
  assert.equal((await student('/dashboard')).tests.length,5);
  await assert.rejects(student('/attempts',{testId:m.id,revision:1}),{status:400});
  await admin('/bank/'+draft.ids[0],{action:'archive',revision:3});
  await assert.rejects(admin('/mocks/'+m.id,{action:'publish',revision:1}),{status:400});
  assert.equal((await admin('/mocks'))[0].status,'draft');
});

test('publish, attempt, unpublish and republish preserve original rules and scores',async t=>{
  const {admin,student,draft,approve}=await setup(t);
  const second=await approve('What is the sum of two and two?');
  const m=await admin('/mocks',{...draft,ids:[second,...draft.ids]});
  const path='/mocks/'+m.id;
  await admin(path,{revision:1,action:'publish'});
  await assert.rejects(admin(path,{revision:1,action:'publish'}),{status:409});
  await assert.rejects(admin(path,{...draft,revision:2}),{status:400});
  const listing=(await student('/dashboard')).tests[0];
  assert.equal(listing.count,2);
  assert.equal(listing.sample,false);
  assert.equal(listing.questions,undefined);
  const start={testId:m.id,revision:listing.revision};
  const a=await student('/attempts',start);
  assert.equal(a.deadline,430000);
  assert.equal(a.questions[0].id,second);
  assert.doesNotMatch(JSON.stringify(a),/"correct"|"source"|"explanation"/);
  await admin(path,{action:'unpublish',revision:2});
  assert.equal((await student('/dashboard')).tests.length,5);
  await assert.rejects(student('/attempts',start),{status:400});
  await admin(path,{...draft,revision:3,marks:5});
  await admin(path,{action:'publish',revision:4});
  await assert.rejects(student('/attempts',start),{status:409});
  const next=await student('/attempts',{...start,revision:5});
  assert.equal(next.questions.length,1);
  const old='/attempts/'+a.id;
  assert.equal((await student(old)).questions.length,2);
  await student(old,{seq:0,index:1,review:[],responses:{[second]:1,[draft.ids[0]]:0}},'PUT');
  const done=await student(old+'/submit',{seq:1});
  assert.equal(done.result.score,1.5);
  assert.equal(done.result.max,4);
  assert.equal((await student('/attempts/'+next.id+'/submit',{seq:0})).result.max,5);
  assert.equal((await student(old)).result.max,4);
});
const syllabus={action:'save',name:'Practice exam',subjects:[{name:'Math',topics:['Addition','Subtraction']}]};
test('exam management requires an admin and rejects duplicate syllabus entries',async t=>{
  const {admin,student,reviewer}=await setup(t);
  await assert.rejects(student('/exams'),{status:403});
  await assert.rejects(reviewer('/exams',syllabus),{status:403});
  for(const subjects of [[],[{name:'Math',topics:[]}],[{name:'Math',topics:['Addition',' addition ']}],
    [...syllabus.subjects,{name:'MATH',topics:['Geometry']}]]){
    await assert.rejects(admin('/exams',{...syllabus,subjects}),{status:400});
  }
  const exam=await admin('/exams',syllabus);
  const path='/exams/'+exam.id;
  const archived=await admin(path,{action:'archive',revision:1});
  assert.ok(archived.archived);
  await assert.rejects(admin(path,{action:'restore',revision:1}),{status:409});
  const restored=await admin(path,{action:'restore',revision:2});
  assert.equal(restored.archived,false);
  assert.deepEqual(await admin('/exams'),[restored]);
});

test('exam mocks enforce topic eligibility and reject stale syllabus revisions',async t=>{
  const {admin,draft}=await setup(t);
  const exam=await admin('/exams',syllabus);
  const path='/exams/'+exam.id;
  const linked={...draft,examId:exam.id,examRevision:1};
  const m=await admin('/mocks',linked);
  await admin(path,{...syllabus,revision:1,subjects:[{name:'Math',topics:['Subtraction']}]});
  await assert.rejects(admin('/mocks/'+m.id,{action:'publish',revision:1}),{status:409});
  await assert.rejects(admin('/mocks',{...linked,examRevision:2}),{status:400});
  await admin(path,{action:'archive',revision:2});
  await assert.rejects(admin('/mocks',{...linked,examRevision:3}),{status:400});
});

test('published mock retains original syllabus across edits and archive',async t=>{
  const {admin,student,draft}=await setup(t);
  const exam=await admin('/exams',syllabus);
  const m=await admin('/mocks',{...draft,examId:exam.id,examRevision:1});
  await admin('/mocks/'+m.id,{action:'publish',revision:1});
  await admin('/exams/'+exam.id,{...syllabus,revision:1,name:'New syllabus'});
  await admin('/exams/'+exam.id,{action:'archive',revision:2});
  const {tests}=await student('/dashboard');
  assert.deepEqual(tests[0].exam,exam);
  assert.equal(tests.filter(t=>!t.exam).length,5);
  const a=await student('/attempts',{testId:m.id,revision:2});
  assert.equal(a.questions.length,1);
  assert.equal(a.questions[0].correct,undefined);
});
test('scheduled competitions enforce shared timing, hidden results, unique entries and tied rankings',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  let now=1000;
  const api=service(db,()=>now);
  async function account(name,role='student'){
    const email=name+'@example.org';
    const {session}=await api('POST','/register',{email,password:'temporary event test'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(path,body,method=body?'POST':'GET')=>(await api(method,path,body,session)).data;
  }
  const admin=await account('admin','admin'),reviewer=await account('staff','reviewer');
  const a=await account('a'),b=await account('b'),c=await account('c');
  const q=await admin('/bank',{question:{subject:'Math',topic:'Sum',prompt:'1+1?',options:['2','1','3','4'],correct:0,explanation:'Private explanation',source:'Fixture'}});
  await admin('/bank/'+q.id,{action:'submit',revision:1});
  await reviewer('/bank/'+q.id,{action:'approve',revision:2,reviewAnswer:0,rights:'Original test fixture'});
  const draft=await admin('/mocks',{action:'save',title:'Timed',ids:[q.id],minutes:1,marks:1,penalty:0.25});
  const schedule={mock:draft.id,revision:1,start:2000};
  await assert.rejects(a('/competitions',schedule),{status:403});
  const event=await admin('/competitions',schedule);
  const path='/competitions/'+event.id;
  await assert.rejects(admin('/competitions',schedule),{status:409});
  await assert.rejects(admin('/mocks/'+draft.id,{action:'publish',revision:1}),{status:409});
  await assert.rejects(a(path+'/join',{}),{status:409});
  now=2000;
  const [entry,again]=await Promise.all([a(path+'/join',{}),a(path+'/join',{})]);
  assert.equal(entry.attempt,again.attempt);
  const url='/attempts/'+entry.attempt;
  await a(url,{seq:0,responses:{[q.id]:0},review:[],index:0},'PUT');
  const receipt=await a(url+'/submit',{seq:1});
  assert.equal(receipt.waiting,true);
  assert.equal(receipt.result,undefined);
  assert.equal((await a('/dashboard')).history[0].score,undefined);
  assert.equal((await a('/progress')).trend.length,0);
  assert.equal((await a('/progress')).study.daily.at(-1).count,0);
  await assert.rejects(a(path+'/standings'),{status:409});
  now=50000;
  for(const [user,answer] of [[b,0],[c,1]]){
    const joined=await user(path+'/join',{});
    const saved=await user('/attempts/'+joined.attempt,{seq:0,responses:{[q.id]:answer},review:[],index:0},'PUT');
    assert.equal(saved.deadline,62000);
  }
  assert.equal((await a('/competitions')).events[0].participants,3);
  now=62000;
  await assert.rejects(b(path+'/join',{}),{status:409});
  const ranks=await c(path+'/standings');
  assert.deepEqual(ranks.map(r=>r.rank),[1,1,3]);
  assert.equal(ranks[2].mine,true);
  assert.equal(ranks[2].score,-0.25);
  assert.equal(ranks[2].percentile,33.33);
  assert.doesNotMatch(JSON.stringify(ranks),/@example|Private explanation|owner/);
  assert.equal((await a(url)).result.score,1);
});

import {publishDrafts} from '../mvp/mock-ui.mjs';
import {filterQuestions} from '../mvp/bank-ui.mjs';

test('batch publishes eligible drafts only and reports stale revisions',async t=>{
  const {admin,student,draft}=await setup(t);
  const stale=await admin('/mocks',draft);
  const current=await admin('/mocks',{...draft,title:'Current'});
  await admin('/mocks/'+stale.id,{...draft,revision:1});
  const result=await publishDrafts(admin,[stale,current]);
  assert.deepEqual(result.published,['Current']);
  assert.match(result.failed[0],/Arithmetic.*changed/);
  const dashboard=await student('/dashboard');
  assert.ok(dashboard.tests.some(m=>m.id===current.id));
  assert.ok(!dashboard.tests.some(m=>m.id===stale.id));
});

test('interrupted batch stops sending requests',async()=>{
  let calls=0;
  await assert.rejects(publishDrafts(async()=>{calls++;throw Error('Disconnected');},[{id:'a'},{id:'b'}]),/interruption/);
  assert.equal(calls,1);
});

test('bank search combines words with status and difficulty',()=>{
  const question={subject:'Math',topic:'Addition',prompt:'Two pairs',source:'Workbook',options:['Four']};
  const items=[{question,status:'review'},{question,status:'draft'}];
  assert.deepEqual(filterQuestions(items,'review',' FOUR math book ','unrated'),[items[0]]);
  assert.deepEqual(filterQuestions(items,'','pairs','hard'),[]);
});

import {readiness} from '../mvp/quality.mjs';

test('manual mock selection rejects repeated prompts and admin audit exposes coverage gaps',async t=>{
  const {admin,student,approve,draft}=await setup(t);
  const copy=await approve('2  +  2?');
  await assert.rejects(admin('/mocks',{...draft,ids:[draft.ids[0],copy]}),/repeated questions/);
  await admin('/exams',{action:'save',name:'Math test',subjects:[{name:'Math',topics:['Addition','Division']}]});
  const {audit}=await admin('/admin/stats');
  assert.equal(audit.duplicates.length,1);
  assert.equal(audit.reports[0].available,1);
  assert.equal(audit.reports[0].topics[1].count,0);
  assert.equal(audit.reports[0].score,25);
  await assert.rejects(student('/admin/stats'),{status:403});
});

test('quality checks distinguish contexts and compare actual option text across reordered keys',()=>{
  const exam={name:'Test',revision:1,subjects:[{name:'Math',topics:['Addition']}]};
  const item=(id,changes={})=>({id,revision:1,status:'approved',author:'a',reviewer:'r',reviewAnswer:changes.correct??1,rights:'Original',question:{
    subject:'Math',topic:'Addition',prompt:'Choose the sum',options:['1','2','3','4'],correct:1,...changes}});
  const variants=[1,2,3].map(n=>item(String(n),{prompt:'Add '+n+' to 1'}));
  const patterns=readiness([...variants,variants[0],{...variants[1],status:'archived'}],[]);
  assert.equal(patterns.templates.length,1);
  assert.equal(patterns.templates[0].count,3);
  const first=item('a'),second=item('b',{prompt:' CHOOSE  the sum ',options:['2','1','4','3'],correct:0});
  const third=item('c',{context:'Other passage'});
  const audit=()=>readiness([first,second,third],[exam,{...exam,archived:true}]);
  assert.equal(audit().conflicts,0);
  assert.equal(audit().reports[0].available,2);
  second.question.correct=1;second.reviewAnswer=1;
  assert.equal(audit().conflicts,1);
  assert.equal(audit().reports[0].available,1);
  second.status='archived';
  assert.equal(audit().duplicates.length,0);
  assert.equal(audit().reports.length,1);
  assert.equal(readiness([first],[exam],new Set([JSON.stringify(['a',1])])).reports[0].available,0);
  const full=Array.from({length:120},(_,i)=>item(String(i),{prompt:'Question '+i}));
  assert.equal(readiness(full,[exam]).reports[0].score,100);
});

test('series enrollment protects lessons and roster, preserves results and closes enrollment',async t=>{
 const {admin,student,reviewer,draft}=await setup(t);
 const exam=await admin('/exams',{action:'save',name:'Exam',subjects:[{name:'Math',topics:['Addition']}]});
 const m=await admin('/mocks',{...draft,examId:exam.id,examRevision:1});
 await admin('/mocks/'+m.id,{action:'publish',revision:1});
 const unit={mock:m.id+':2',lesson:'Review addition'};
 const save={action:'save',title:'My series',units:[unit]};
 await assert.rejects(student('/courses',save),{status:403});
 await assert.rejects(reviewer('/courses'),{status:403});
 await assert.rejects(admin('/courses',{...save,units:[unit,unit]}),{status:400});
 const {id}=await admin('/courses',save);
 assert.equal((await student('/courses')).items.length,0);
 await admin('/courses',{action:'publish',id,version:1});
 await assert.rejects(admin('/courses',{...save,id,version:1}),{status:409});
 const series=async()=> (await student('/courses')).items[0];
 assert.equal((await series()).units[0].lesson,undefined);
 await student('/courses',{action:'join',id});
 await assert.rejects(student('/courses',{action:'join',id}),{status:409});
 assert.equal((await series()).units[0].lesson,unit.lesson);
 assert.equal((await series()).roster,undefined);
 const attempt=await student('/attempts',{testId:m.id,revision:2});
 assert.equal((await series()).units[0].resume,attempt.id);
 await student('/attempts/'+attempt.id+'/submit',{seq:0});
 assert.equal((await series()).completed,1);
 await admin('/courses',{action:'close',id,version:2});
 assert.equal((await series()).units[0].review,attempt.id);
 await admin('/mocks/'+m.id,{action:'unpublish',revision:2});
 assert.equal((await series()).units[0].available,false);
 await assert.rejects(admin('/courses',{id,action:'publish',version:3}),{status:409});
 const [member]=(await admin('/courses')).items[0].roster;
 await admin('/courses',{id,action:'remove',owner:member.owner});
 assert.equal(await series(),undefined);
 await assert.rejects(student('/courses',{id,action:'join'}),{status:409});
 assert.ok((await student('/attempts/'+attempt.id)).result);
});

test('legacy approvals require fresh independent review before mock publication',async t=>{
  const {db,admin,reviewer,draft}=await setup(t);
  const mock=await admin('/mocks',draft);
  const id=draft.ids[0],path='/bank/'+id;
  db.run("UPDATE question_versions SET state=json_remove(state,'$.rights','$.reviewer') WHERE id=? AND revision=3",id);
  const legacy=(await admin('/bank')).items[0];
  assert.equal(legacy.eligible,false);
  await assert.rejects(admin('/mocks/'+mock.id,{action:'publish',revision:1}),/usage rights/);
  await admin(path,{action:'submit',revision:3});
  await reviewer(path,{action:'approve',revision:4,reviewAnswer:1,rights:'Original test exercise'});
  assert.equal((await admin('/bank')).items[0].eligible,true);
  await assert.rejects(admin('/mocks/'+mock.id,{action:'publish',revision:1}),{status:409});
  await admin('/mocks/'+mock.id,{...draft,revision:1});
  assert.equal((await admin('/mocks/'+mock.id,{action:'publish',revision:2})).status,'published');
});
