import {reviewed,validate} from './bank.mjs';
import {questionKey} from './progress.mjs';
import {matchesPlan,identity,constable,matchesConstable} from './planner.mjs';
import {examForMock} from './exams.mjs';
import {randomUUID} from 'node:crypto';

function requireValue(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}
const latest=`SELECT state FROM mock_versions m WHERE revision=(
  SELECT MAX(revision) FROM mock_versions WHERE id=m.id)`;
export async function published(db){
  const rows=await db.all(latest+" AND status='published' ORDER BY changed DESC");
  return rows.map(row=>JSON.parse(row.state));
}
export async function compose(db,body){
  const {title,minutes,marks,penalty,ids}=body;
  const {fullLength=false}=body;
  requireValue(typeof fullLength==='boolean','Invalid full-length setting.');
  requireValue(!fullLength||ids?.length===120,'Full-length practice requires exactly 120 questions.');
  const points=n=>Number.isFinite(n)&&n>=0&&n<=100&&Number(n.toFixed(2))===n;
  requireValue(typeof title==='string'&&title.trim()&&title.length<=120,'Enter a title up to 120 characters.');
  requireValue(Number.isInteger(minutes)&&minutes>=1&&minutes<=600,'Choose 1 to 600 whole minutes.');
  requireValue(points(marks)&&marks>0&&points(penalty),'Use positive marks and a nonnegative penalty, each up to 100 with two decimals.');
  requireValue(Array.isArray(ids)&&ids.length>0&&ids.length<=300&&ids.every(id=>typeof id==='string')&&new Set(ids).size===ids.length,'Choose 1 to 300 distinct questions.');
  const rows=await db.all(`SELECT state FROM question_versions q WHERE id IN (${ids.map(()=>'?').join(',')})
    AND revision=(SELECT MAX(revision) FROM question_versions WHERE id=q.id)`,...ids);
  const approved=new Map();
  for(const row of rows){
    const item=JSON.parse(row.state);
    if(item.status!=='approved')continue;
    requireValue(reviewed(item),'Send this question for independent review and document usage rights before using it.');
    validate(item.question);
    approved.set(item.id,{...item.question,id:item.id,revision:item.revision});
  }
  requireValue(approved.size===ids.length,'An item is unavailable. Select approved questions only.');
  const questions=ids.map(id=>approved.get(id));
  requireValue(new Set(questions.map(identity)).size===questions.length,'Remove repeated questions with the same prompt and context.');
  const exam=await examForMock(db,body.examId,body.examRevision,questions);
  const pattern=body.pattern??null;
  if(pattern!==null){
    requireValue(pattern===constable.id&&!exam&&!fullLength,'Choose a supported standalone pattern.');
    requireValue(minutes===120&&marks===1&&matchesConstable(questions),'Constable practice requires 120 minutes and 100 one-mark questions matching all five section quotas.');
  }
  const plan=body.plan??null;
  if(plan!==null)requireValue(matchesPlan(plan,questions),'Selection does not match the requested distribution or contains duplicate questions.');
  return {title:title.trim(),minutes,marks,penalty,questions,exam,fullLength,...(pattern?{pattern}:{}),
    plan:plan?.map(({subject,topic,difficulty,count})=>({subject,topic,difficulty,count}))??null};
}

export async function manageMocks(db,user,method,path,body,now){
  requireValue(user.role==='admin','Admin access required.',403);
  if(method==='GET'&&path==='/mocks'){
    const rows=await db.all(latest+' ORDER BY changed DESC');
    const corrected=new Set((await db.all('SELECT question_key FROM corrections')).map(r=>r.question_key));
    return rows.map(row=>{
      const mock=JSON.parse(row.state);
      const count=mock.questions.filter(q=>corrected.has(questionKey(q))).length;
      return count?{...mock,correctionCount:count}:mock;
    });
  }
  const match=path.match(/^\/mocks\/([a-f0-9-]+)$/);
  requireValue(method==='POST'&&(match||path==='/mocks'),'Unknown endpoint.',404);
  let previous;
  const conflict='This mock changed. Refresh the list to see its latest version.';
  if(match){
    const row=await db.one(latest+' AND id=?',match[1]);
    requireValue(row,'Unknown mock.',404);
    previous=JSON.parse(row.state);
    requireValue(previous.revision===body.revision,conflict,409);
  }
  const {action}=body;
  const allowed=previous?.status==='published'?['unpublish']:previous?['save','publish']:['save'];
  requireValue(allowed.includes(action),'Save a draft before publishing. Unpublish before editing.');
  let content;
  if(action==='save')content=await compose(db,body);
  else if(action==='publish'){
    requireValue(!await db.one('SELECT id FROM competitions WHERE mock=? AND ends>?',previous.id,now),'This mock is reserved for a competition.',409);
    content=await compose(db,{...previous,examId:previous.exam?.id,examRevision:previous.exam?.revision,ids:previous.questions.map(q=>q.id)});
    requireValue(content.questions.every((q,i)=>q.revision===previous.questions[i].revision),'Review changed questions and save again.',409);
  }else content=previous;
  const mock={...content,id:previous?.id??randomUUID(),revision:(previous?.revision??0)+1,
    status:action==='publish'?'published':'draft'};
  const saved=await db.run(`INSERT INTO mock_versions(id,revision,status,actor,changed,state)
    VALUES (?,?,?,?,?,?) ON CONFLICT(id,revision) DO NOTHING`,
    mock.id,mock.revision,mock.status,user.id,now,JSON.stringify(mock));
  requireValue(saved,conflict,409);
  return mock;
}
