import {readiness} from './quality.mjs';
import {randomUUID} from 'node:crypto';
import {evaluate} from '../src/engine.mjs';
import {questionKey} from './progress.mjs';

const roles=['student','author','reviewer'];
export async function manageUsers(db,actor,method,body,now){
  if(method==='GET'){
    const accounts=await db.all(`SELECT u.id,u.email,u.role,p.display_name AS name,
      (SELECT COUNT(*) FROM attempts a WHERE a.owner=u.id) AS attempts
      FROM users u LEFT JOIN profiles p ON p.owner=u.id ORDER BY u.email`);
    const changes=await db.all(`SELECT a.email AS actor,t.email AS target,c.previous_role,c.new_role,c.changed
      FROM role_changes c JOIN users a ON a.id=c.actor JOIN users t ON t.id=c.target
      ORDER BY c.changed DESC LIMIT 20`);
    return {accounts,changes};
  }
  const {id,previous,role}=body;
  if(method!=='PUT'||typeof id!=='string'||!roles.includes(previous)||!roles.includes(role)||role===previous)
    throw Object.assign(Error('Choose a different non-admin role.'),{status:400});
  if(id===actor.id)throw Object.assign(Error('Cannot change your own role.'),{status:403});
  const event=randomUUID();
  await db.batch([
    ['UPDATE users SET role=? WHERE id=? AND role=?',role,id,previous],
    ['DELETE FROM sessions WHERE owner=?',id],
    ['INSERT INTO role_changes(id,actor,target,previous_role,new_role,changed) VALUES (?,?,?,?,?,?)',event,actor.id,id,previous,role,now]
  ],true);
  return {role};
}

export async function platformStats(db,now){
  const roles={student:0,author:0,reviewer:0,admin:0};
  for(const row of await db.all('SELECT role,COUNT(*) AS n FROM users GROUP BY role'))roles[row.role]=Number(row.n);
  const questions={draft:0,review:0,approved:0,archived:0};
  const difficulty={easy:0,medium:0,hard:0,unrated:0};
  const subjects=new Map(),items=[];
  for(const row of await db.all('SELECT state FROM question_versions q WHERE revision=(SELECT MAX(revision) FROM question_versions WHERE id=q.id) ORDER BY id')){
    const item=JSON.parse(row.state);
    items.push(item);
    const {status,question:q}=item;
    questions[status]++;
    if(status==='archived')continue;
    if(!subjects.has(q.subject))subjects.set(q.subject,{name:q.subject,total:0,approved:0});
    const subject=subjects.get(q.subject);
    subject.total++;
    if(status==='approved'){
      subject.approved++;
      difficulty[q.difficulty||'unrated']++;
    }
  }
  const corrected=new Set((await db.all('SELECT question_key FROM corrections')).map(r=>r.question_key));
  const quality={open:0,pending:0,corrections:corrected.size,outdated:0};
  for(const row of await db.all('SELECT question_key,state FROM report_events r WHERE revision=(SELECT MAX(revision) FROM report_events WHERE id=r.id)')){
    const {status}=JSON.parse(row.state);
    if(!corrected.has(row.question_key)&&['open','pending'].includes(status))quality[status]++;
  }
  const mocks={draft:0,published:0};
  const metrics=new Map();
  function group(test){
    const key=JSON.stringify([test.id,test.revision]);
    if(!metrics.has(key))metrics.set(key,{title:test.title,revision:test.revision,started:0,completed:0,scoreSum:0,correct:0,answered:0});
    return metrics.get(key);
  }
  for(const row of await db.all('SELECT state FROM mock_versions m WHERE revision=(SELECT MAX(revision) FROM mock_versions WHERE id=m.id)')){
    const mock=JSON.parse(row.state);
    mocks[mock.status]++;
    if(mock.status==='published'){
      group(mock);
      if(mock.questions.some(q=>corrected.has(questionKey(q))))quality.outdated++;
    }
  }
  const attempts={active:0,completed:0};
  for(const row of await db.all('SELECT state FROM attempts')){
    const a=JSON.parse(row.state);
    const m=group(a.snapshot);
    m.started++;
    if(a.submittedAt===null&&a.deadline>now){attempts.active++;continue;}
    const result=a.result??evaluate(a.snapshot,a);
    attempts.completed++;
    m.completed++;
    m.scoreSum+=result.score/result.max;
    m.correct+=result.correct;
    m.answered+=result.correct+result.incorrect;
  }
  const performance=[...metrics.values()].map(({title,revision,started,completed,scoreSum,correct,answered})=>({
    title,revision,started,completed,
    average:completed?Math.round(100*scoreSum/completed):null,
    accuracy:answered?Math.round(100*correct/answered):null
  })).sort((a,b)=>b.started-a.started);
  const exams=(await db.all('SELECT state FROM exam_versions e WHERE revision=(SELECT MAX(revision) FROM exam_versions WHERE id=e.id) ORDER BY changed DESC')).map(row=>JSON.parse(row.state));
  const audit=readiness(items,exams,corrected);
  return {audit,roles,questions,mocks,attempts,difficulty,subjects:[...subjects.values()],quality,performance};
}
