import {randomUUID} from 'node:crypto';
import {startAttempt,evaluate} from '../src/engine.mjs';
import {compose} from './mocks.mjs';

function check(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status});
}

export function standings(entries,owner){
  const sorted=entries.map(entry=>{
    const a=JSON.parse(entry.state);
    const r=a.result??evaluate(a.snapshot,a);
    return {alias:'Candidate '+entry.attempt.slice(0,8),mine:entry.owner===owner,score:r.score,accuracy:r.accuracy};
  }).sort((a,b)=>b.score-a.score||a.alias.localeCompare(b.alias));
  let rank=0;
  for(let i=0;i<sorted.length;i++){
    const row=sorted[i];
    if(!i||row.score!==sorted[i-1].score)rank=i+1;
    row.rank=rank;
    row.percentile=Math.round(10000*(sorted.length-rank+1)/sorted.length)/100;
  }
  return sorted;
}

export async function competitions(db,user,method,path,body,now){
  if(method==='POST'&&path==='/competitions'){
    check(user.role==='admin','Admin access required.',403);
    check(typeof body.mock==='string'&&Number.isSafeInteger(body.start)&&body.start>now&&body.start<=now+366*86400000,'Choose a future start within one year.');
    const row=await db.one('SELECT state FROM mock_versions WHERE id=? ORDER BY revision DESC LIMIT 1',body.mock);
    const draft=row&&JSON.parse(row.state);
    check(draft?.status==='draft'&&draft.revision===body.revision,'Select a current draft.',409);
    const content=await compose(db,{...draft,examId:draft.exam?.id,examRevision:draft.exam?.revision,ids:draft.questions.map(q=>q.id)});
    check(content.questions.every((q,i)=>q.revision===draft.questions[i].revision),'Refresh changed questions before scheduling.',409);
    const id=randomUUID();
    const test={...content,id,revision:1,title:'Competition · '+draft.title};
    const end=body.start+test.minutes*60000;
    const saved=await db.run('INSERT INTO competitions(id,mock,revision,starts,ends,actor,state) VALUES (?,?,?,?,?,?,?) ON CONFLICT(mock,revision) DO NOTHING',
      id,draft.id,draft.revision,body.start,end,user.id,JSON.stringify(test));
    check(saved,'This draft revision is already scheduled.',409);
    return {id};
  }
  if(method==='GET'&&path==='/competitions'){
    const rows=await db.all(`SELECT c.*,(SELECT COUNT(*) FROM entrants WHERE event=c.id) AS total,
      (SELECT attempt FROM entrants WHERE event=c.id AND owner=?) AS mine FROM competitions c ORDER BY starts DESC`,user.id);
    return {admin:user.role==='admin',student:user.role==='student',now,events:rows.map(row=>{
      const {title,questions,marks,penalty,minutes}=JSON.parse(row.state);
      const start=Number(row.starts),end=Number(row.ends);
      return {id:row.id,title,count:questions.length,minutes,marks,penalty,start,end,
        status:now<start?'scheduled':now<end?'live':'finished',participants:Number(row.total),attempt:row.mine};
    })};
  }
  const match=path.match(/^\/competitions\/([a-f0-9-]+)\/(join|standings)$/);
  check(match,'Unknown event.',404);
  const event=await db.one('SELECT * FROM competitions WHERE id=?',match[1]);
  check(event,'Unknown event.',404);
  if(method==='GET'&&match[2]==='standings'){
    check(now>=Number(event.ends),'Standings are available after closing.',409);
    const rows=await db.all('SELECT e.owner,e.attempt,a.state FROM entrants e JOIN attempts a ON e.attempt=a.id WHERE e.event=?',event.id);
    return standings(rows,user.id);
  }
  check(method==='POST'&&match[2]==='join'&&user.role==='student','Student access required.',403);
  check(now>=Number(event.starts)&&now<Number(event.ends),'This event is not open.',409);
  const find=()=>db.one('SELECT attempt FROM entrants WHERE event=? AND owner=?',event.id,user.id);
  const existing=await find();
  if(existing)return existing;
  const a=startAttempt(JSON.parse(event.state),Number(event.starts));
  a.competition=event.id;
  const attempt=randomUUID();
  try{
    await db.batch([
      ['INSERT INTO attempts VALUES (?,?,?,?,0)',attempt,user.id,now,JSON.stringify(a)],
      ['INSERT INTO entrants(event,owner,attempt) VALUES (?,?,?)',event.id,user.id,attempt]
    ]);
  }catch(error){
    const concurrent=await find();
    if(concurrent)return concurrent;
    throw error;
  }
  return {attempt};
}
