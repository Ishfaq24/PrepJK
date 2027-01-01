import {checkAnswer} from './answer-check.mjs';
import {validateFormat} from './formats.mjs';
import {importCSV} from './csv.mjs';
import {randomUUID} from 'node:crypto';

function requireValue(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}
function field(value,name,max){
  requireValue(typeof value==='string' && value.trim() && value.length<=max,
    'Enter '+name+' (up to '+max+' characters).');
  return value.trim();
}
export function validate(q){
  requireValue(Array.isArray(q?.options)&&q.options.length===4,'Provide four choices.');
  const options=q.options.map(value=>field(value,'an option',500));
  requireValue(new Set(options.map(o=>o.normalize('NFKC').replace(/\s+/g,' ').toLowerCase())).size===4,'Options must be distinct.');
  requireValue(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4,'Select the correct option.');
  requireValue(q.difficulty===undefined||['easy','medium','hard','unrated'].includes(q.difficulty),'Choose easy, medium, hard or unrated.');
  return {...validateFormat(q),...(q.difficulty&&q.difficulty!=='unrated'?{difficulty:q.difficulty}:{}),subject:field(q.subject,'a subject',100),topic:field(q.topic,'a topic',100),
    prompt:field(q.prompt,'a question',2000),options,correct:q.correct,
    explanation:field(q.explanation,'an explanation',3000),source:field(q.source,'a source',500)};
}

export function reviewed(item){
  return item.status==='approved' && item.reviewAnswer===item.question.correct && !checkAnswer(item.question)?.issue && !!item.author && !!item.reviewer &&
    item.author!==item.reviewer && typeof item.rights==='string' && !!item.rights.trim();
}
function actionEvent(action,item){
  return action==='approve'&&item.disagreement?'disagreement':action;
}
function actions(q,user){
  const admin=user.role==='admin';
  const own=q.author===user.id;
  if(q.status==='draft' && own && (admin||user.role==='author'))return ['edit','submit','archive'];
  if(q.status==='review' && !own && (admin||user.role==='reviewer'))return ['approve','return'];
  if(admin && q.status==='approved' && !reviewed(q))return ['submit','archive'];
  if(admin && ['draft','approved'].includes(q.status))return ['archive'];
  return [];
}

export async function bank(db,user,method,path,body,now){
  requireValue(['author','reviewer','admin'].includes(user.role),'Staff access required.',403);
  if(method==='POST'&&path==='/bank/csv')return importCSV(db,user,body,now,validate);
  const history=path.match(/^\/bank\/([a-f0-9-]+)\/history$/);
  if(method==='GET'&&history){
    const rows=await db.all('SELECT revision,event,changed,state FROM question_versions WHERE id=? ORDER BY revision DESC',history[1]);
    requireValue(rows.length,'Question unavailable.',404);
    const item=JSON.parse(rows[0].state);
    requireValue(user.role==='admin'||item.author===user.id||(user.role==='reviewer'&&item.status==='review'),'Access denied.',403);
    requireValue(!actions(item,user).includes('approve'),'History is hidden during independent review.',403);
    return rows.map(row=>({revision:row.revision,event:row.event,changed:Number(row.changed),feedback:JSON.parse(row.state).feedback,question:JSON.parse(row.state).question}));
  }
  const canCreate=user.role!=='reviewer';
  const conflict='This question changed. Refresh the question bank.';
  const expose=q=>{
    const allowed=actions(q,user);
    if(allowed.includes('approve')){
      const {correct,explanation,...question}=q.question;
      return {id:q.id,revision:q.revision,status:q.status,question,eligible:false,actions:allowed};
    }
    return {...q,eligible:reviewed(q),actions:allowed};
  };
  if(method==='GET'&&path==='/bank'){
    const rows=await db.all(`SELECT state FROM question_versions v WHERE revision=(
      SELECT MAX(revision) FROM question_versions WHERE id=v.id
    ) ORDER BY changed DESC`);
    const items=rows.map(row=>JSON.parse(row.state)).filter(q=>
      user.role==='admin'||(user.role==='author'?q.author===user.id:q.status==='review'));
    return {canCreate,items:items.map(expose)};
  }
  let next;
  if(method==='POST'&&path==='/bank'){
    requireValue(canCreate,'Author access required.',403);
    next={id:randomUUID(),author:user.id,revision:1,status:'draft',question:validate(body.question)};
  }else{
    const match=path.match(/^\/bank\/([a-f0-9-]+)$/);
    requireValue(match&&method==='POST','Unknown endpoint.',404);
    const row=await db.one('SELECT state FROM question_versions WHERE id=? ORDER BY revision DESC LIMIT 1',match[1]);
    requireValue(row,'Question unavailable.',404);
    const q=JSON.parse(row.state);
    const {action,revision}=body;
    requireValue(actions(q,user).includes(action),'Action unavailable.',403);
    requireValue(revision===q.revision,conflict,409);
    next={...q,revision:revision+1};
    if(action==='edit')next.question=validate(body.question);
    if(action==='submit'){
      next.status='review';
      delete next.rights;
      delete next.reviewer;
      delete next.reviewAnswer;
      delete next.disagreement;
    }
    if(action==='approve'){
      const issue=checkAnswer(q.question)?.issue;
      requireValue(!issue,issue+'. Return this question to the author for correction.');
      const rights=field(body.rights,'a usage rights reference',500);
      requireValue(Number.isInteger(body.reviewAnswer)&&body.reviewAnswer>=0&&body.reviewAnswer<4,'Choose your answer before approval.');
      next.reviewAnswer=body.reviewAnswer;
      if(body.reviewAnswer!==q.question.correct){
        next.status='draft';
        next.disagreement=true;
        next.feedback='Reviewer chose '+('ABCD'[body.reviewAnswer])+'. Check the answer and explanation against the source before resubmitting.';
      }else{
        next.rights=rights;
        next.reviewer=user.id;
        next.status='approved';
      }
    }
    if(action==='archive')next.status='archived';
    if(action==='return'){
      next.status='draft';
      next.feedback=field(body.feedback,'a revision request',1000);
    }
    if(action==='submit')delete next.feedback;
  }
  // Each transition and its audit record are a single immutable insert.
  const saved=await db.run('INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?) ON CONFLICT(id,revision) DO NOTHING',
    next.id,next.revision,user.id,now,next.revision===1?'create':actionEvent(body.action,next),JSON.stringify(next));
  requireValue(saved,conflict,409);
  if(user.role==='reviewer'&&next.status==='draft')
    return {id:next.id,revision:next.revision,status:next.status,disagreement:!!next.disagreement,actions:[]};
  return expose(next);
}
