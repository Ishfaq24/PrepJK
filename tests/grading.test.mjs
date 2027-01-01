import test from 'node:test';
import assert from 'node:assert/strict';
import {papers} from '../mvp/beta-papers.mjs';
import {retryQuestion,revisionFeedback} from '../mvp/reports-ui.mjs';
import {startAttempt,evaluate,answer,submit} from '../src/engine.mjs';

test('revision and retry respect approved option A without changing the original key',()=>{
  const original={id:'a',options:['170','190','160','180'],correct:1};
  const q=retryQuestion(original,[{question:'a',correct:0,explanation:'Smaller angle'}]);
  assert.equal(original.correct,1);
  assert.equal(revisionFeedback(q,0),'Correct.');
  assert.match(revisionFeedback(q,1),/^Incorrect.*B.*A\. 170/);
  assert.equal(retryQuestion(original,[]),original);
});

test('every beta option is graded against its key, including changed answers',()=>{
  for(const paper of papers()){
    for(let offset=0;offset<4;offset++){
      let a=startAttempt(paper);
      for(const q of paper.questions){
        if(q.topic==='Clocks'){
          const hour=Number(q.prompt.match(/(\d+):20/)[1]);
          const gap=Math.abs(hour*30+10-120);
          assert.equal(Number(q.options[q.correct]),Math.min(gap,360-gap));
        }
        a=answer(a,paper,q.id,q.correct);
        a=answer(a,paper,q.id,(q.correct+offset)%4);
      }
      const result=evaluate(paper,submit(a));
      assert.equal(result.score,offset?-30:120);
      for(const row of result.rows)assert.equal(row.state,offset?'incorrect':'correct');
    }
  }
});
