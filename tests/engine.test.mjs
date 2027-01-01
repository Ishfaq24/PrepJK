import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tests} from '../src/questions.mjs';
import {startAttempt,answer,toggleReview,remaining,isExpired,submit,evaluate,restore} from '../src/engine.mjs';
const t=tests[0], now=1000;

test('120-question scores match integer hundredths for every correct, incorrect and blank count',()=>{
  const questions=Array.from({length:120},(_,i)=>({...t.questions[0],id:'item'+i,correct:1}));
  for(const [marks,penalty] of [[100,25],[125,33]]){
    const paper={...t,questions,marks:marks/100,penalty:penalty/100};
    const attempt=startAttempt(paper,now);
    for(let right=0;right<=120;right++){
      attempt.responses=Object.fromEntries(questions.slice(0,right).map(q=>[q.id,1]));
      for(let wrong=0;wrong<=120-right;wrong++){
        if(wrong)attempt.responses[questions[right+wrong-1].id]=0;
        const result=evaluate(paper,attempt);
        assert.equal(result.score,(right*marks-wrong*penalty)/100);
        assert.equal(result.max,120*marks/100);
        assert.equal(result.correct,right);
        assert.equal(result.incorrect,wrong);
        assert.equal(result.unanswered,120-right-wrong);
        assert.equal(result.accuracy,right+wrong?Math.round(100*right/(right+wrong)):0);
      }
    }
  }
});
test('scoring: correct, wrong, unanswered and negative marking',()=>{let a=startAttempt(t,now);a=answer(a,t,t.questions[0].id,1,now);a=answer(a,t,t.questions[1].id,0,now);const r=evaluate(t,a);assert.equal(r.score,.75);assert.equal(r.correct,1);assert.equal(r.incorrect,1);assert.equal(r.unanswered,22);assert.equal(r.accuracy,50);});
test('clear answer and review toggle',()=>{let a=startAttempt(t,now);a=answer(a,t,'q1',1,now);a=answer(a,t,'q1',null,now);assert.deepEqual(a.responses,{});a=toggleReview(a,'q1',now);assert.deepEqual(a.review,['q1']);assert.deepEqual(toggleReview(a,'q1',now).review,[]);});
test('deadline is stable across restore and rejects late response',()=>{const a=startAttempt(t,now);const b=restore(JSON.stringify(a),tests);assert.equal(b.deadline,a.deadline);assert.equal(remaining(b,b.deadline-1001),2);assert.equal(isExpired(b,b.deadline),true);assert.equal(answer(b,t,'q1',1,b.deadline),b);});
test('submission is idempotent and locks responses',()=>{const a=submit(startAttempt(t,now),now+100);assert.equal(submit(a,now+200),a);assert.equal(answer(a,t,'q1',1,now+200),a);});
test('expiry submission records deadline',()=>{const a=startAttempt(t,now);assert.equal(submit(a,a.deadline+999).submittedAt,a.deadline);});
test('restores valid attempt, rejects malformed data and mismatched revision',()=>{const a=startAttempt(t,now);assert.deepEqual(restore(JSON.stringify(a),tests),a);assert.equal(restore('{',tests),null);assert.equal(restore(JSON.stringify({...a,revision:99}),tests),null);assert.equal(restore(JSON.stringify({...a,responses:{q1:9}}),tests),null);});
test('all sample tests have valid unique questions and answer keys',()=>{for(const t of tests){assert.equal(new Set(t.questions.map(q=>q.id)).size,t.questions.length);for(const q of t.questions){assert.equal(q.options.length,4);assert.ok(q.correct>=0&&q.correct<q.options.length);assert.ok(q.explanation);}}});
test('zero attempted answers has defined accuracy',()=>{assert.equal(evaluate(t,startAttempt(t,now)).accuracy,0);});
