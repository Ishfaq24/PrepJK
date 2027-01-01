import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {beta} from '../mvp/beta.mjs';

test('beta participation, day seven eligibility, feedback replacement and withdrawal',async t=>{
 const db=await database(':memory:');
 t.after(()=>db.close());
 const student={id:'u',role:'student'},admin={role:'admin'};
 db.run("INSERT INTO users VALUES ('u','a@example.org','s','h','student')");
 const day=86400000,now=day*15;
 const stats=time=>beta(db,admin,'GET',{},time);
 const call=(method,body={})=>beta(db,student,method,body,now);
 await assert.rejects(call('POST'),{status:400});
 await assert.rejects(call('PUT',{interest:'yes',issue:'none'}),{status:409});
 await assert.rejects(beta(db,admin,'DELETE',{},now),{status:403});
 await assert.rejects(beta(db,{role:'author'},'GET',{},now),{status:403});
 await call('POST',{consent:true});
 assert.equal((await stats(now)).issues.unanswered,1);
 await call('PUT',{interest:'yes',issue:'crash'});
 await call('PUT',{interest:'no',issue:'content'});
 await assert.rejects(call('PUT',{interest:'invalid',issue:'none'}),{status:400});
 for(const [i,started] of [now-1,now+1,now+7*day].entries())
   db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',String(i),'u',started,JSON.stringify({submittedAt:i===2?null:started+1}));
 assert.equal((await stats(now+7*day)).eligible,0);
 const result=await stats(now+8*day);
 assert.deepEqual([result.members,result.activated,result.started,result.completed,result.returned,result.eligible],[1,1,2,1,1,1]);
 assert.deepEqual(result.outcomes,{manual:0,expired:0,unknown:1});
 for(const finishReason of ['manual','expired'])
   db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',finishReason,'u',now,JSON.stringify({submittedAt:now+1,finishReason}));
 assert.deepEqual((await stats(now+8*day)).outcomes,{manual:1,expired:1,unknown:1});
 assert.equal(result.interests.no,1);
 assert.equal(result.issues.crash,0);
 assert.equal(result.issues.content,1);
 assert.ok(!JSON.stringify(result).includes('owner'));
 await call('DELETE');
 assert.equal((await stats(now+8*day)).members,0);
 assert.equal(db.one('SELECT COUNT(*) AS n FROM attempts').n,5);
});

test('beta imports require an author and create only unpublished drafts',async t=>{
 const {importDrafts}=await import('../mvp/seed-beta.mjs');
 const db=await database(':memory:');
 t.after(()=>db.close());
 db.run("INSERT INTO users VALUES ('a','author@example.org','s','h','author')");
 await assert.rejects(importDrafts(db,'missing'),/existing author/);
 assert.equal(await importDrafts(db,'a'),515);
 assert.equal(await importDrafts(db,'a'),0);
 assert.equal(db.one("SELECT COUNT(*) AS n FROM question_versions WHERE json_extract(state,'$.status')='draft' AND actor='a'").n,515);
 assert.equal(db.one('SELECT COUNT(*) AS n FROM mock_versions').n,0);
});

test('beta outcomes count duplicate submits once and distinguish automatic expiry',async t=>{
 const {service}=await import('../mvp/service.mjs');
 const db=await database(':memory:');
 t.after(()=>db.close());
 let now=1000;
 const backend=service(db,()=>now);
 const {session}=await backend('POST','/register',{email:'beta@example.org',password:'test beta reporting'});
 const api=async(path,body)=>(await backend(body?'POST':'GET',path,body,session)).data;
 await api('/beta',{consent:true});
 const start=()=>api('/attempts',{testId:'demo-mock'});
 const first=await start();
 for(let i=0;i<2;i++)await api('/attempts/'+first.id+'/submit',{seq:first.seq});
 const second=await start();
 now=second.deadline;
 await api('/attempts/'+second.id);
 const report=await beta(db,{role:'admin'},'GET',{},now);
 assert.deepEqual(report.outcomes,{manual:1,expired:1,unknown:0});
 assert.equal(report.completed,2);
});

test('GK drafts fill Constable quotas only in a simulated reviewed bank',async t=>{
 const {importDrafts}=await import('../mvp/seed-beta.mjs');
 const {constablePlan,matchesConstable,identity}=await import('../mvp/planner.mjs');
 const db=await database(':memory:');
 t.after(()=>db.close());
 db.run("INSERT INTO users VALUES ('a','author@example.org','s','h','author')");
 await importDrafts(db,'a');
 const rows=db.all('SELECT state FROM question_versions').map(r=>JSON.parse(r.state));
 assert.equal(constablePlan(rows).ids.length,0);
 const gk=rows.filter(r=>r.question.subject.endsWith(' GK'));
 assert.equal(new Set(gk.map(r=>identity(r.question))).size,35);
 for(const {question:q} of gk){
   assert.equal(new URL(q.source).protocol,'https:');
   assert.ok(q.options[q.correct]&&q.explanation);
 }
 const {ids,shortages}=constablePlan(rows.map(r=>({...r,status:'approved'})));
 assert.deepEqual(shortages,[]);
 assert.ok(matchesConstable(rows.filter(r=>ids.includes(r.id)).map(r=>r.question)));
});

test('legacy beta correction retains IDs, requires review and survives repeat imports',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {queueCorrections,priorIds}=await import('../mvp/beta-corrections.mjs');
 const {importDrafts}=await import('../mvp/seed-beta.mjs');
 const {papers}=await import('../mvp/beta-papers.mjs');
 const {checkAnswer}=await import('../mvp/answer-check.mjs');
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec("CREATE TABLE question_versions(id TEXT,revision INTEGER,actor TEXT,changed INTEGER,event TEXT,state TEXT,PRIMARY KEY(id,revision))");
 const insert=db.prepare('INSERT INTO question_versions VALUES (?,?,?,?,?,?)');
 for(const {id,revision,...question} of papers().flatMap(p=>p.questions)){
   if(!priorIds.has(id)&&!question.prompt.includes('eagles'))continue;
   const key=priorIds.get(id)??id;
   if(question.topic==='Clocks'){
     question.prompt='What is the smaller angle in degrees between the hands at 10:20?';
     question.options=['198','190','189','187'];
   }else if(question.topic==='Vocabulary'){
     question.prompt='Which meaning is closest to “anxious”?';
     question.options=['worried','tired','unwilling','keen'];
   }else{
     const index=question.options.indexOf('seeing');
     question.options[index<0?(question.correct+1)%4:index]='seing';
   }
   insert.run(key,1,'a',1,'beta-import',JSON.stringify({id:key,revision,question,author:'a',status:'approved'}));
 }
 const before=db.prepare('SELECT * FROM question_versions WHERE revision=1').all();
 assert.equal(queueCorrections(db).length,8);
 assert.deepEqual(queueCorrections(db),[]);
 assert.deepEqual(db.prepare('SELECT * FROM question_versions WHERE revision=1').all(),before);
 const dest=await database(':memory:');
 t.after(()=>dest.close());
 dest.run("INSERT INTO users VALUES ('a','author@example.org','s','h','author')");
 for(const r of db.prepare('SELECT * FROM question_versions').all()){
   dest.run('INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?)',r.id,r.revision,r.actor,r.changed,r.event,r.state);
   if(r.revision===2){
     const item=JSON.parse(r.state);
     assert.equal(item.status,'review');
     assert.equal(item.reviewer,undefined);
     assert.equal(checkAnswer(item.question)?.issue,null);
   }
 }
 assert.equal(await importDrafts(dest,'a'),507);
 assert.equal(await importDrafts(dest,'a'),0);
 assert.equal(dest.one('SELECT COUNT(DISTINCT id) AS n FROM question_versions').n,515);
});
