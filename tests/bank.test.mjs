import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const question={subject:'Math',topic:'Arithmetic',prompt:'What is 3 + 4?',
  options:['5','6','7','8'],correct:2,explanation:'Three plus four equals seven.',source:'Original test fixture'};

async function setup(t){
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  async function account(role,name=role){
    const email=name+'@example.org';
    const {session}=await api('POST','/register',{email,password:'test account only'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(body,id='')=>(await api(body?'POST':'GET',id?'/bank/'+id:'/bank',body,session)).data;
  }
  return {db,account};
}

test('bank enforces staff roles and private drafts',async t=>{
  const {account}=await setup(t);
  const student=await account('student'),author=await account('author');
  const reviewer=await account('reviewer'),other=await account('author','other');
  await assert.rejects(student(),{status:403});
  await assert.rejects(student({question}),{status:403});
  await assert.rejects(reviewer({question}),{status:403});
  const draft=await author({question});
  assert.equal((await other()).items.length,0);
  assert.equal((await reviewer()).items.length,0);
  await assert.rejects(other({action:'edit',revision:1,question},draft.id),{status:403});
});
test('independent review, changes, approval and archive retain all revisions',async t=>{
  const {account,db}=await setup(t);
  const admin=await account('admin'),review=await account('reviewer');
  let item=await admin({question});
  const act=async(user,action,extra={})=>{
    item=await user({revision:item.revision,action,...extra},item.id);
  };
  await act(admin,'submit');
  await assert.rejects(act(admin,'approve'),{status:403});
  await assert.rejects(act(review,'return'),{status:400});
  await act(review,'return',{feedback:'Show the calculation.'});
  assert.equal((await admin()).items[0].feedback,'Show the calculation.');
  await act(admin,'edit',{question:{...question,explanation:'3 + 4 = 7'}});
  await act(admin,'submit');
  assert.equal((await review()).items[0].question.explanation,undefined);
  await assert.rejects(act(review,'approve'),{status:400});
  await assert.rejects(act(review,'approve',{rights:'   '}),{status:400});
  await act(review,'approve',{rights:'Original exercise',reviewAnswer:2});
  assert.equal(item.rights,'Original exercise');
  assert.notEqual(item.author,item.reviewer);
  assert.equal(item.status,'approved');
  await assert.rejects(act(admin,'edit',{question}),{status:403});
  await act(admin,'archive');
  assert.equal(item.status,'archived');
  const rows=await db.all('SELECT event,state FROM question_versions ORDER BY revision');
  assert.deepEqual(rows.map(r=>r.event),['create','submit','return','edit','submit','approve','archive']);
  assert.deepEqual(JSON.parse(rows[0].state).question,question);
});
test('invalid options and stale edits cannot overwrite a valid revision',async t=>{
  const {account}=await setup(t);
  const author=await account('author');
  for(const invalid of [{correct:4},{options:['a','A ','b','c']},{source:' '},{prompt:''}]){
    await assert.rejects(author({question:{...question,...invalid}}),{status:400});
  }
  const {id}=await author({question});
  const edit=()=>author({action:'edit',revision:1,question},id);
  const results=await Promise.allSettled([edit(),edit()]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
  assert.equal((await author()).items[0].revision,2);
});

import {reviewBatch} from '../mvp/bank-ui.mjs';

test('bulk review checks permissions and notes before sending, preserves revisions and stops on uncertain writes',async()=>{
  const items=['first','stale','third','lost','never'].map(id=>({id,reviewAnswer:2,actions:['approve','return'],revision:4}));
  const sent=[];
  const api=async(path,body)=>{
    sent.push({path,body});
    if(path.endsWith('stale'))throw Object.assign(Error('Changed'),{status:409});
    if(path.endsWith('lost'))throw Error('Offline');
    return {id:path.split('/').pop()};
  };
  await assert.rejects(reviewBatch(api,items,'approve','   '));
  await assert.rejects(reviewBatch(api,items,'submit'));
  await assert.rejects(reviewBatch(api,[items[0],items[0]],'return','Check'));
  assert.equal(sent.length,0);
  const result=await reviewBatch(api,items,'approve',' Original ');
  assert.equal(sent.length,4);
  assert.deepEqual(sent[0].body,{action:'approve',revision:4,reviewAnswer:2,rights:'Original'});
  assert.deepEqual(result.saved,[{id:'first'},{id:'third'}]);
  assert.deepEqual(result.failed,['stale - Changed']);
  assert.equal(result.uncertain,'lost');
  await reviewBatch(api,[items[0]],'return','Check explanation');
  assert.deepEqual(sent.at(-1).body,{action:'return',revision:4,feedback:'Check explanation'});
});

import {papers} from '../mvp/beta-papers.mjs';
import {checkAnswer} from '../mvp/answer-check.mjs';
import {readiness} from '../mvp/quality.mjs';

test('recalculate supported beta keys and catch every alternative key',()=>{
  const bank=papers();
  assert.deepEqual(bank.map(p=>p.questions.filter(checkAnswer).length),[120,120,120,120]);
  for(const q of bank.flatMap(p=>p.questions).filter(checkAnswer)){
    assert.equal(checkAnswer(q)?.issue,null,q.prompt);
    for(let correct=0;correct<4;correct++){
      if(correct!==q.correct)assert.equal(checkAnswer({...q,correct}).issue,'Incorrect key');
    }
  }
  assert.ok(bank[3].questions.every(q=>!q.options.includes('seing')));
});

const sum={...question,prompt:'Solve for x if 2x - 3 = 11.'};
test('reject incorrect approval without changing the review revision',async t=>{
  const {account}=await setup(t);
  const author=await account('author'),reviewer=await account('reviewer');
  const {id}=await author({question:{...sum,correct:1}});
  await author({action:'submit',revision:1},id);
  await assert.rejects(reviewer({action:'approve',revision:2,reviewAnswer:1,rights:'Original'},id),/Incorrect key/);
  assert.equal((await reviewer()).items[0].revision,2);
  await reviewer({action:'return',revision:2,feedback:'Check algebra'},id);
  await assert.rejects(author({question:{...sum,options:['a b','A  B','7','8']}}),/distinct/);
});

test('flag draft disagreements without penalizing a valid approved revision',()=>{
  const item={id:'a',revision:1,author:'a',reviewer:'b',rights:'Original',reviewAnswer:2,status:'approved',question:sum};
  const draft={...item,id:'d',status:'draft',question:{...sum,correct:0}};
  const exams=[{name:'Math',subjects:[{name:'Math',topics:['Arithmetic']}]}];
  const audit=readiness([item,draft],exams);
  assert.equal(audit.duplicates[0].disagreement,true);
  assert.equal(audit.conflicts,0);
  assert.equal(audit.answers.issues.length,1);
  assert.equal(audit.reports[0].available,1);
  const invalid=readiness([{...draft,status:'approved'}],exams);
  assert.equal(invalid.answers.ineligible,1);
  assert.equal(invalid.reports[0].covered,0);
  assert.equal(checkAnswer({...sum,options:['14/2','7','8','9']}).issue,'Multiple matching options');
  assert.equal(checkAnswer({...sum,options:['1','2','3','4']}).issue,'No matching option');
});

test('legacy clock and gerund errors are detected even when the correct choice is missing',()=>{
  const clock={prompt:'What is the smaller angle in degrees between the hands at 10:20?',options:['189','190','191','192'],correct:1};
  assert.deepEqual(checkAnswer(clock),{expected:170,issue:'No matching option'});
  const gerund={prompt:'Complete the sentence in standard English. The children enjoy ___ eagles.',options:['see','saw','seen','seing'],correct:3};
  assert.deepEqual(checkAnswer(gerund),{expected:'seeing',issue:'No matching option'});
  assert.match(checkAnswer({...gerund,prompt:gerund.prompt.replace('The children enjoy ___ eagles.','Yesterday Mira ___ three eagles.'),correct:1}).issue,/Misspelled/);
  assert.equal(checkAnswer({...gerund,options:['fly','seeing','watching','watch']}),null);
  assert.equal(checkAnswer({...clock,prompt:'Continue the constant second-difference series 1, 2, 3, 5, 7.'}),null);
});

test('reference checks flag ambiguous wording and leave unknown definitions for editors',()=>{
  const q={prompt:'Which meaning is closest to “anxious”?',options:['worried','keen','tired','unwilling'],correct:0};
  assert.match(checkAnswer(q).issue,/Ambiguous/);
  assert.equal(checkAnswer({...q,prompt:'Which option stores files?'}),null);
  assert.equal(checkAnswer({...q,prompt:'Which option sorts query results?',options:['SELECT','ORDER BY','UPDATE','DELETE']}).issue,'Incorrect key');
});

test('Constable inventory does not count drafts as eligible or fill absent GK sections',()=>{
  const items=papers().flatMap(p=>p.questions.map(question=>({id:question.id,question,status:'draft'})));
  const {sections}=readiness(items,[]);
  assert.deepEqual(sections.map(s=>s.inventory),[25,0,0,25,15]);
  assert.equal(sections.reduce((sum,s)=>sum+s.eligible,0),0);
  Object.assign(items[0],{author:'a',reviewer:'b',rights:'Original',reviewAnswer:items[0].question.correct,status:'approved'});
  assert.equal(readiness(items,[]).sections[3].eligible,1);
});

test('GK references verify keys independently of option order and map distinct inventory',async()=>{
  const {gkDrafts}=await import('../mvp/gk-drafts.mjs');
  const {gkReference}=await import('../mvp/gk-reference.mjs');
  const items=gkDrafts().map(question=>({id:question.id,status:'draft',question}));
  assert.equal(items.length,35);
  for(const {question:q} of items){
    assert.equal(gkReference(q.prompt).source,q.source);
    assert.equal(checkAnswer({...q,options:q.options.toReversed(),correct:3-q.correct}).issue,null);
    for(let i=1;i<4;i++)assert.equal(checkAnswer({...q,correct:(q.correct+i)%4}).issue,'Incorrect key');
  }
  const {gkTopics,sections}=readiness([...items,items[0]],[]);
  assert.deepEqual(sections.map(s=>s.inventory),[0,25,10,0,0]);
  assert.equal(gkTopics.reduce((n,t)=>n+t.count,0),35);
  assert.ok(gkTopics.every(t=>!t.eligible));
  assert.equal(gkTopics.find(t=>t.topic==='Rivers and lakes').count,4);
  assert.equal(gkTopics.find(t=>t.topic==='United Nations').count,6);
});

test('blind review protects history, records disagreements and requires fresh answers',async t=>{
  const {account}=await setup(t);
  const author=await account('author'),reviewer=await account('reviewer'),admin=await account('admin');
  const {id}=await author({question});
  await author({action:'submit',revision:1},id);
  for(const user of [admin,reviewer]){
    const item=(await user()).items[0];
    assert.ok(!('correct' in item.question)&&!('explanation' in item.question));
    await assert.rejects(user(undefined,id+'/history'),{status:403});
  }
  const approve={action:'approve',revision:2,rights:'Original'};
  for(const reviewAnswer of [undefined,null,4,-1,'2',false]){
    await assert.rejects(reviewer({...approve,reviewAnswer},id),{status:400});
  }
  const result=await reviewer({...approve,reviewAnswer:0},id);
  assert.equal(result.disagreement,true);
  assert.equal(result.question,undefined);
  assert.equal((await reviewer()).items.length,0);
  const draft=(await author()).items[0];
  assert.equal(draft.status,'draft');
  assert.equal(draft.eligible,false);
  assert.match(draft.feedback,/chose A/);
  assert.equal(readiness([draft],[]).progress.disagreements,1);
  assert.equal((await author(undefined,id+'/history'))[0].event,'disagreement');
  await author({action:'submit',revision:3},id);
  const pending=(await reviewer()).items[0];
  assert.equal(pending.reviewAnswer,undefined);
  assert.equal(pending.feedback,undefined);
  await assert.rejects(reviewer({...approve,reviewAnswer:2},id),{status:409});
  const approved=await reviewer({...approve,revision:4,reviewAnswer:2},id);
  assert.equal(approved.eligible,true);
  assert.equal(readiness([approved],[]).progress.eligible,1);
});

test('bulk approval preflights all choices before sending any decisions',async()=>{
  let writes=0;
  const items=[0,undefined].map((reviewAnswer,i)=>({id:String(i),actions:['approve'],reviewAnswer}));
  await assert.rejects(reviewBatch(()=>writes++,items,'approve','Original'),/every selected/);
  assert.equal(writes,0);
});
