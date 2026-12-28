import {test} from 'node:test';
import assert from 'node:assert/strict';

test('practice flow across reload, manual submission and timed expiry',async t=>{
  let raw=null, click, tick, modal=false;
  const app={focus(){},
    addEventListener(event,fn){if(event==='click')click=fn;},
    querySelector(){return {focus(){},showModal(){modal=true;}};}
  };
  const storage={getItem:()=>raw,setItem:(_,value)=>{raw=value;}};
  globalThis.window={localStorage:storage,scrollTo(){}};
  globalThis.document={querySelector:s=>['#clock','#filter'].includes(s)?null:app,addEventListener(){}};
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;});
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  function press(action,data={}){
    click({target:{closest:()=>({dataset:{action,...data},classList:{contains:()=>false}})}});
  }
  await import('../src/app.mjs');
  press('instructions',{id:'demo-mock'});
  press('start');
  press('answer',{i:'1'});
  press('review');
  press('next');
  await import('../src/app.mjs?reload');
  press('resume');
  assert.match(app.innerHTML,/QUESTION 2 OF 24/);
  assert.match(app.innerHTML,/Question 1, answered, marked for review/);
  press('confirm');
  assert.ok(modal);
  press('cancel');
  press('confirm');
  press('submit');
  assert.match(app.innerHTML,/class="score">1 /);
  assert.equal(app.innerHTML.match(/class="card review-card"/g).length,24);
  press('home');
  press('instructions',{id:'section-0'});
  press('start');
  const deadline=JSON.parse(raw).deadline;
  t.mock.method(Date,'now',()=>deadline+100);
  tick();
  assert.equal(JSON.parse(raw).submittedAt,deadline);
  assert.match(app.innerHTML,/Review answers/);
});


