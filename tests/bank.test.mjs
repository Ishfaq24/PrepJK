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
  assert.equal((await review()).items[0].question.explanation,'3 + 4 = 7');
  await assert.rejects(act(review,'approve'),{status:400});
  await assert.rejects(act(review,'approve',{rights:'   '}),{status:400});
  await act(review,'approve',{rights:'Original exercise'});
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
  const items=['first','stale','third','lost','never'].map(id=>({id,actions:['approve','return'],revision:4}));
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
  assert.deepEqual(sent[0].body,{action:'approve',revision:4,rights:'Original'});
  assert.deepEqual(result.saved,[{id:'first'},{id:'third'}]);
  assert.deepEqual(result.failed,['stale - Changed']);
  assert.equal(result.uncertain,'lost');
  await reviewBatch(api,[items[0]],'return','Check explanation');
  assert.deepEqual(sent.at(-1).body,{action:'return',revision:4,feedback:'Check explanation'});
});
