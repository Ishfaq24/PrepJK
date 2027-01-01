import {reviewed} from './bank.mjs';
import {attemptHistory} from './history.mjs';
import {randomUUID} from 'node:crypto';
import {startAttempt,evaluate} from '../src/engine.mjs';
import {tests} from '../src/questions.mjs';
import {published} from './mocks.mjs';
import {istDay,questionKey,topicId,topicOf} from './progress.mjs';

const intervals=[1,3,7,14,30];
const dayLabel=day=>new Date(day*86400000).toISOString().slice(0,10);
const titles={daily:'Daily quiz',adaptive:'Adaptive practice',revision:'Due for revision'};
const textKey=q=>JSON.stringify([q.prompt,q.context||''].map(t=>t.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')));

export function schedule(history,now){
  const states=new Map();
  const finished=history.filter(a=>a.submittedAt!==null&&a.submittedAt<=now&&(!a.competition||a.deadline<=now));
  for(const a of finished.sort((a,b)=>a.submittedAt-b.submittedAt)){
    const day=istDay(a.submittedAt);
    for(const {q,state} of a.result.rows??[]){
      if(state==='unanswered')continue;
      const key=questionKey(q),previous=states.get(key);
      const correct=state==='correct';
      // Repeating a card before it is due cannot advance its interval.
      if(correct&&previous?.correct&&previous.due>day)continue;
      const level=correct?Math.min((previous?.level??-1)+1,intervals.length-1):-1;
      states.set(key,{correct,level,due:day+(intervals[level]??1),q});
    }
  }
  return states;
}

export function selectPractice(pool,history,now){
  const today=istDay(now),states=schedule(history,now);
  const topics=new Map();
  for(const {q,correct} of states.values()){
    if(!topicOf(q))continue;
    const id=topicId(q);
    const t=topics.get(id)??{right:0,total:0};
    t.total++;
    if(correct)t.right++;
    topics.set(id,t);
  }
  const items=pool.map(q=>{
    const state=states.get(questionKey(q));
    const t=topics.get(topicId(q));
    const accuracy=t?t.right/t.total:0.5;
    const priority=state?(state.due<=today?(state.correct?1:0):3):2;
    return {q,state,priority,accuracy};
  });
  const daily=pool.length?Array.from({length:Math.min(10,pool.length)},(_,i)=>pool[(today*7+i)%pool.length]):[];
  items.sort((a,b)=>a.priority-b.priority||a.accuracy-b.accuracy||(a.state?.due??0)-(b.state?.due??0));
  const due=items.filter(i=>i.priority<2);
  const upcoming=new Map();
  for(const {state} of items){
    if(state?.due>today)upcoming.set(state.due,(upcoming.get(state.due)||0)+1);
  }
  return {daily,adaptive:items.filter(i=>i.priority<3).slice(0,10).map(i=>i.q),
    overdue:due.filter(i=>i.state.due<today).length,missedDue:due.filter(i=>!i.state.correct).length,
    revision:due.slice(0,10).map(i=>i.q),due:due.length,
    upcoming:[...upcoming].sort(([a],[b])=>a-b).map(([day,count])=>({date:dayLabel(day),count}))};
}

export async function practicePool(db,now,mocks){
  const blocked=new Set();
  for(const row of await db.all('SELECT state FROM competitions WHERE ends>?',now)){
    for(const q of JSON.parse(row.state).questions)blocked.add(textKey(q));
  }
  const corrected=new Set((await db.all('SELECT question_key FROM corrections')).map(r=>r.question_key));
  const approved=new Set();
  for(const row of await db.all('SELECT state FROM question_versions v WHERE revision=(SELECT MAX(revision) FROM question_versions WHERE id=v.id)')){
    const q=JSON.parse(row.state);
    if(reviewed(q))approved.add(questionKey(q));
  }
  const pool=[],seen=new Set();
  for(const test of [...(mocks??await published(db)),tests[0]]){
    for(const q of test.questions){
      const key=textKey(q);
      if(seen.has(key)||blocked.has(key)||corrected.has(questionKey(q)))continue;
      if(test.status==='published'&&!approved.has(questionKey(q)))continue;
      seen.add(key);
      pool.push(q);
    }
  }
  return pool;
}

export function focusPlans(pool,history,now){
  const groups=new Map();
  const graded=history.filter(a=>a.result&&a.submittedAt<=now&&(!a.competition||a.deadline<=now))
    .sort((a,b)=>b.submittedAt-a.submittedAt);
  for(const a of graded)for(const {q,state} of a.result.rows){
    if(state==='unanswered'||!topicOf(q))continue;
    const key=topicId(q);
    if(!groups.has(key))groups.set(key,{key,subject:q.subject,topic:topicOf(q),seen:new Map(),questions:[]});
    const g=groups.get(key);
    if(g.seen.size<10&&!g.seen.has(questionKey(q)))g.seen.set(questionKey(q),state);
  }
  for(const q of pool)if(topicOf(q))groups.get(topicId(q))?.questions.push(q);
  const plans=[];
  for(const {key,subject,topic,seen,questions} of groups.values()){
    const wrong=[...seen.values()].filter(v=>v==='incorrect').length;
    if(!wrong||!questions.length)continue;
    const priority=q=>seen.get(questionKey(q))==='incorrect'?0:seen.has(questionKey(q))?2:1;
    const selected=questions.sort((a,b)=>priority(a)-priority(b)).slice(0,5);
    plans.push({key,subject,topic,wrong,answered:seen.size,count:selected.length,questions:selected});
  }
  // One miss should not displace a recurring problem on similar error rates.
  const priority=p=>p.wrong/(p.answered+2);
  return plans.sort((a,b)=>priority(b)-priority(a)||b.wrong-a.wrong);
}

export async function practice(db,owner,mode,now,focus){
  const today=istDay(now);
  const pool=await practicePool(db,now);
  const history=[],existing=new Map();
  for(const {id,a,count} of await attemptHistory(db,owner)){
    if(a.submittedAt===null&&now>=a.deadline){
      a.submittedAt=a.deadline;
      a.result=evaluate(a.snapshot,a);
    }
    if(a.practice&&(a.practice==='daily'?istDay(a.startedAt)===today:a.submittedAt===null)){
      existing.set(a.practice==='focus'?a.focus:a.practice,{id,done:a.submittedAt!==null,count});
    }
    history.push(a);
  }
  const sessionKey=mode==='focus'?focus:mode;
  if(existing.has(sessionKey))return {id:existing.get(sessionKey).id};
  const plan=selectPractice(pool,history,now);
  if(!mode)return {date:dayLabel(today),due:plan.due,upcoming:plan.upcoming,
    sessions:Object.entries(titles).map(([type,title])=>({type,title,count:plan[type].length,...existing.get(type)}))};
  const target=mode==='focus'?focusPlans(pool,history,now).find(p=>p.key===focus):null;
  const questions=mode==='focus'?target?.questions??[]:plan[mode];
  if(!questions.length)throw Object.assign(Error('No eligible questions. Refresh your practice schedule.'),{status:409});
  const id=randomUUID();
  const test={id:'practice-'+mode+'-'+id,revision:1,title:titles[mode]+' · '+dayLabel(today),minutes:questions.length,marks:1,penalty:0.25,questions};
  if(target)test.title='Topic practice - '+target.topic;
  const a={...startAttempt(test,now),practice:mode,...(target?{focus}:{})};
  const insert=['INSERT INTO attempts VALUES (?,?,?,?,0)',id,owner,now,JSON.stringify(a)];
  if(mode==='daily'){
    try{
      await db.batch([insert,['INSERT INTO daily_entries(owner,day_num,attempt) VALUES (?,?,?)',owner,today,id]]);
    }catch(e){
      const prior=await db.one('SELECT attempt FROM daily_entries WHERE owner=? AND day_num=?',owner,today);
      if(prior)return {id:prior.attempt};
      throw e;
    }
  }else await db.run(...insert);
  return {id};
}
