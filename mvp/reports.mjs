import {randomUUID} from 'node:crypto';
import {questionKey} from './progress.mjs';

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}
function text(value){
  check(typeof value==='string'&&value.trim()&&value.length<=1500,'Provide a reason of up to 1,500 characters.');
  return value.trim();
}
const staff=user=>['reviewer','admin'].includes(user.role);
const latest=`SELECT * FROM report_events e WHERE revision=(SELECT MAX(revision) FROM report_events WHERE id=e.id)`;
const insert='INSERT INTO report_events(id,revision,owner,question_key,actor,changed,state) VALUES (?,?,?,?,?,?,?)';
async function commit(db,statements){
  try{await db.batch(statements);}
  catch(e){
    if(e.code==='23505'||e.message.includes('UNIQUE constraint failed'))check(false,'Already reported or updated. Refresh the list.',409);
    throw e;
  }
}

export async function annotations(db,rows){
  const notes=[];
  for(let i=0;i<rows.length;i+=300){
    const keys=rows.slice(i,i+300).map(row=>questionKey(row.q));
    const found=await db.all('SELECT state FROM corrections WHERE question_key IN ('+keys.map(()=>'?').join(',')+')',...keys);
    notes.push(...found.map(row=>JSON.parse(row.state)));
  }
  return notes;
}

export async function reports(db,user,method,path,body,now,read){
  if(method==='POST'&&path==='/reports'){
    check(typeof body.attempt==='string','Select a completed attempt.');
    const a=await read(body.attempt,'progress');
    check(a.result,'Submit the test first.',409);
    const q=a.result.rows.find(r=>r.q.id===body.question)?.q;
    check(q,'Unknown question.',404);
    const {kind,proposed}=body;
    check(['key','wording','explanation','other'].includes(kind),'Choose an issue type.');
    if(kind==='key')check(Number.isInteger(proposed)&&proposed>=0&&proposed<q.options.length&&proposed!==q.correct,'Choose a different answer.');
    const id=randomUUID(),key=questionKey(q);
    check(!await db.one('SELECT 1 FROM corrections WHERE question_key=?',key),'A correction already exists. Reopen the result.',409);
    const report={id,revision:1,status:'open',kind,q,title:a.title,attempt:a.id,reason:text(body.reason),
      proposed:kind==='key'?proposed:undefined};
    await commit(db,[[insert,id,1,user.id,key,user.id,now,JSON.stringify(report)]]);
    return {id,status:'open'};
  }
  if(method==='GET'&&(path==='/reports'||path==='/reports/queue')){
    const queue=path.endsWith('/queue');
    check(!queue||staff(user),'Reviewer access required.',403);
    const rows=queue?await db.all(latest+' ORDER BY changed DESC'):await db.all(latest+' AND owner=? ORDER BY changed DESC',user.id);
    const impact=new Map();
    if(queue&&rows.length){
      for(const {state} of await db.all('SELECT state FROM attempts')){
        const a=JSON.parse(state);
        for(const q of a.snapshot.questions){
          const key=questionKey(q);
          if(!impact.has(key))impact.set(key,{active:0,completed:0,answers:{}});
          const stats=impact.get(key);
          if(a.submittedAt===null&&a.deadline>now){stats.active++;continue;}
          stats.completed++;
          const choice=a.responses[q.id];
          if(choice!==undefined)stats.answers[choice]=(stats.answers[choice]??0)+1;
        }
      }
    }
    const notes=new Map((await annotations(db,rows.map(r=>JSON.parse(r.state)))).map(n=>[n.key,n]));
    return rows.map(row=>{
      const r=JSON.parse(row.state),note=notes.get(row.question_key);
      const item={...r,changed:Number(row.changed),correction:note};
      if(note&&r.status!=='approved')item.status='resolved';
      if(queue){
        delete item.attempt;
        const stats=impact.get(row.question_key);
        const choice=note?.correct??r.fix?.correct??r.proposed;
        if(stats)item.impact={active:stats.active,completed:stats.completed,changed:choice===undefined?null:
          choice===r.q.correct?0:(stats.answers[choice]??0)+(stats.answers[r.q.correct]??0)};
        item.canReview=row.owner!==user.id&&row.actor!==user.id&&!note;
      }
      return item;
    });
  }
  const match=path.match(/^\/reports\/([a-f0-9-]+)$/);
  check(match&&method==='POST','Unknown endpoint.',404);
  check(staff(user),'Reviewer access required.',403);
  const row=await db.one(latest+' AND id=?',match[1]);
  check(row,'Report unavailable.',404);
  const r=JSON.parse(row.state);
  check(body.revision===r.revision&&!await db.one('SELECT 1 FROM corrections WHERE question_key=?',row.question_key),'Report already updated.',409);
  check(row.owner!==user.id&&row.actor!==user.id,'A different reviewer is required.',403);
  const {action}=body;
  const allowed=r.status==='open'?['propose','dismiss']:r.status==='pending'?['approve','dismiss']:[];
  check(allowed.includes(action),'Action unavailable.',409);
  const statements=[];
  if(action==='propose'){
    check(Number.isInteger(body.correct)&&body.correct>=0&&body.correct<r.q.options.length,'Choose an answer.');
    r.fix={correct:body.correct,explanation:text(body.explanation)};
    check(r.fix.correct!==r.q.correct||r.fix.explanation!==r.q.explanation,'Change the answer or explanation.');
    r.status='pending';
  }else if(action==='dismiss'){
    r.decision=text(body.reason);
    r.status='dismissed';
  }else{
    const note={key:row.question_key,question:r.q.id,...r.fix};
    statements.push(['INSERT INTO corrections(question_key,state) VALUES (?,?)',row.question_key,JSON.stringify(note)]);
    const bank=await db.one('SELECT state FROM question_versions WHERE id=? ORDER BY revision DESC LIMIT 1',r.q.id);
    if(bank){
      const item=JSON.parse(bank.state);
      check(item.revision===r.q.revision&&item.status==='approved','Question bank revision has changed. Review the current version first.',409);
      item.revision++;
      // The correction remains visible on existing attempts. Reuse needs a new review.
      item.status='review';
      delete item.reviewAnswer;
      delete item.reviewer;
      delete item.rights;
      item.question={...item.question,...r.fix};
      statements.push(['INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?)',
        item.id,item.revision,user.id,now,'correction',JSON.stringify(item)]);
    }
    r.status='approved';
  }
  r.revision++;
  statements.push([insert,r.id,r.revision,row.owner,row.question_key,user.id,now,JSON.stringify(r)]);
  await commit(db,statements);
  return {status:r.status};
}
