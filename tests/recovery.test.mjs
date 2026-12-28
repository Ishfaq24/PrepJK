import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tests} from '../src/questions.mjs';
import {startAttempt,answer,submit,evaluate,navigate,restore,toggleReview} from '../src/engine.mjs';
import {attemptStore} from '../src/storage.mjs';

const t=tests[0];
test('submitted score survives edits and removal from catalogue',()=>{
  const source=structuredClone(t);
  const a=submit(answer(startAttempt(source,0),source,'q1',1,1),2);
  source.questions[0].correct=2;
  source.marks=10;
  const saved=restore(JSON.stringify(a),[]);
  assert.equal(evaluate(source,saved).score,1);
  assert.equal(saved.snapshot.questions[0].correct,1);
});
test('legacy attempt upgrades once and retains progress',()=>{
  const {snapshot,...legacy}=navigate(startAttempt(t,0),3,1);
  let raw=JSON.stringify({...legacy,version:1});
  const store=attemptStore(()=>({getItem:()=>raw,setItem:(_,value)=>{raw=value;}}));
  assert.equal(store.load([]).attempt,null);
  assert.equal(store.load(tests).attempt.index,3);
  assert.deepEqual(store.load([]).attempt.snapshot,t);
});
test('blocked storage and corrupt data produce warnings',()=>{
  const blocked=attemptStore(()=>{throw Error();});
  assert.ok(blocked.load(tests).error);
  assert.ok(blocked.save(startAttempt(t)));
  assert.ok(attemptStore(()=>({getItem:()=>'{'})).load(tests).error);
});
test('navigation and review respect bounds and locks',()=>{
  const a=startAttempt(t,0);
  for(const i of [-1,24,0.1]) assert.equal(navigate(a,i,1),a);
  assert.equal(toggleReview(a,'missing',1),a);
  assert.equal(navigate(a,1,a.deadline),a);
  const done=submit(a,1);
  assert.equal(navigate(done,1,2),done);
});
test('invalid deadline, question key and submission time are rejected',()=>{
  const a=startAttempt(t,0);
  for(const change of [{deadline:1},{submittedAt:-1},{submittedAt:a.deadline+1}]){
    assert.equal(restore(JSON.stringify({...a,...change}),tests),null);
  }
  a.snapshot.questions[0].correct=7;
  assert.equal(restore(JSON.stringify(a),tests),null);
});
