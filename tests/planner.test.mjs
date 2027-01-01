import test from 'node:test';
import assert from 'node:assert/strict';
import {coverage,generate,allocate,matchesPlan,distribution} from '../mvp/planner.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

const exam={subjects:[{name:'Math',topics:['Addition','Division']}]};
const item=(id,difficulty,prompt=id,topic='Addition',status='approved')=>({
  id,status,question:{subject:'Math',topic,difficulty,prompt}
});
const quota=(difficulty,count=1,topic='Addition')=>({subject:'math',topic,difficulty,count});
const items=[item('a','easy'),item('b','hard'),item('c',undefined),item('d','hard','D','Addition','draft'),item('e','hard','E','Other')];

test('plan selects exact difficulty quotas, including unrated legacy questions',()=>{
  const plan=[quota('easy'),quota('hard'),quota('unrated')];
  const ids=generate(items,exam,plan);
  assert.deepEqual(ids,['a','b','c']);
  const selected=items.slice(0,3).map(i=>i.question);
  assert.ok(matchesPlan(plan,selected));
  assert.ok(matchesPlan(distribution(selected),selected));
  assert.ok(!matchesPlan([quota('hard',3)],selected));
  const rows=coverage(exam,selected);
  assert.deepEqual(rows[0].counts,{easy:1,medium:0,hard:1,unrated:1});
  assert.deepEqual(rows[1].counts,{easy:0,medium:0,hard:0,unrated:0});
});
test('shortages exclude drafts, out-of-syllabus and duplicate prompts',()=>{
  assert.throws(()=>generate(items,exam,[quota('hard',2)]),/1 available, 2 requested/);
  assert.throws(()=>generate(items,exam,[quota('hard',1,'Other')]),/0 available/);
  assert.throws(()=>generate([...items,item('x','hard',' B ')],exam,[quota('hard',2)]),/1 available/);
  for(const n of [0,-1,1.5,301])assert.throws(()=>generate(items,exam,[quota('hard',n)]));
});
test('readiness reports exact shortages across shared prompts and excluded approvals',()=>{
  const bank=[item('a','easy','same'),item('b','hard','same'),{...item('c','hard'),eligible:false}];
  const plan=[quota('easy'),quota('hard',2),quota('medium',1,'Division')];
  const result=allocate(bank,exam,plan);
  assert.deepEqual(result.ids,['a']);
  assert.deepEqual(result.shortages,[{...plan[1],available:0,missing:2},{...plan[2],available:0,missing:1}]);
});
test('overlapping question pools can reassign a duplicate rather than underfill',()=>{
  const bank=[item('a','easy','same'),item('b','easy','other'),item('c','hard','same')];
  assert.deepEqual(generate(bank,exam,[quota('easy'),quota('hard')],()=>0.99),['b','c']);
});
test('CSV difficulty, independent approval, plan validation and publication',async t=>{
  const db=await database(':memory:');
  t.after(()=>db.close());
  const api=service(db);
  async function account(role){
    const email=role+'@example.org';
    const {session}=await api('POST','/register',{email,password:'local testing only'});
    await db.run('UPDATE users SET role=? WHERE email=?',role,email);
    return async(path,body)=>(await api(body?'POST':'GET',path,body,session)).data;
  }
  const admin=await account('admin'),reviewer=await account('reviewer');
  const header='subject,topic,prompt,option_a,option_b,option_c,option_d,correct,explanation,source';
  const row='Math,Addition,One plus one?,1,2,3,4,B,Two units,Original';
  const invalid=await admin('/bank/csv',{action:'preview',csv:header+',difficulty\n'+row+',unknown'});
  assert.equal(invalid.errors,1);
  const csv=header+',format,context,difficulty\n'+row+',single,,Hard';
  await admin('/bank/csv',{action:'import',csv});
  const [draft]=(await admin('/bank')).items;
  assert.equal(draft.question.difficulty,'hard');
  await admin('/bank/'+draft.id,{action:'submit',revision:1});
  await reviewer('/bank/'+draft.id,{action:'approve',revision:2,reviewAnswer:draft.question.correct,rights:'Original test fixture'});
  const plan=[quota('hard')];
  const ids=generate((await admin('/bank')).items,null,plan);
  const body={action:'save',title:'Practice',minutes:10,marks:1,penalty:0.25,ids,plan};
  await assert.rejects(admin('/mocks',{...body,fullLength:true}),/exactly 120/);
  await assert.rejects(admin('/mocks',{...body,fullLength:'false'}),{status:400});
  await assert.rejects(admin('/mocks',{...body,plan:[quota('easy')]}),{status:400});
  const mock=await admin('/mocks',body);
  const live=await admin('/mocks/'+mock.id,{action:'publish',revision:1});
  assert.deepEqual(live.plan,plan);
  assert.equal(live.questions[0].difficulty,'hard');
});
test('full 300 question allocation keeps distinct IDs',()=>{
  const bank=Array.from({length:300},(_,i)=>item('q'+i,'hard'));
  const ids=generate(bank,exam,[quota('hard',300)]);
  assert.equal(new Set(ids).size,300);
});

test('Constable preset enforces distinct section quotas, duration and marks on the server',async()=>{
  const {constable,constablePlan,matchesConstable}=await import('../mvp/planner.mjs');
  const {compose}=await import('../mvp/mocks.mjs');
  const bank=constable.sections.flatMap(([subject,count,alias])=>Array.from({length:count},(_,i)=>{
    const id=subject+i;
    return {id,revision:1,status:'approved',author:'a',reviewer:'r',reviewAnswer:0,rights:'Original',question:{
      subject:alias,topic:'Fixture',prompt:id,options:['a','b','c','d'],correct:0,source:'Fixture',explanation:'Example'}};
  }));
  const db={all:async()=>bank.map(row=>({state:JSON.stringify(row)}))};
  const {ids,shortages}=constablePlan(bank,Math.random);
  assert.equal(ids.length,100);
  assert.deepEqual(shortages,[]);
  assert.equal(constablePlan(bank.slice(1)).shortages[0].missing,1);
  const body={pattern:constable.id,title:'Practice',minutes:120,marks:1,penalty:0.25,ids};
  assert.ok(matchesConstable((await compose(db,body)).questions));
  for(const change of [{minutes:90},{marks:2},{pattern:'unknown'},{fullLength:true}])
    await assert.rejects(compose(db,{...body,...change}),{status:400});
  bank[0].question.subject='Reasoning';
  await assert.rejects(compose(db,body),{status:400});
});
