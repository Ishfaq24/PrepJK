import {randomUUID} from 'node:crypto';

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}
const latest=`SELECT state FROM exam_versions e WHERE revision=(
  SELECT MAX(revision) FROM exam_versions WHERE id=e.id)`;
const key=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();

function label(value){
  check(typeof value==='string'&&value.trim()&&value.length<=100,'Enter names of 1 to 100 characters.');
  return value.trim();
}
function syllabus(subjects){
  check(Array.isArray(subjects)&&subjects.length&&subjects.length<=50,'Include 1–50 subjects.');
  const seen=new Set();
  return subjects.map(s=>{
    const name=label(s?.name);
    check(!seen.has(key(name)),'Subject names must be distinct.');
    seen.add(key(name));
    check(Array.isArray(s.topics)&&s.topics.length&&s.topics.length<=100,'Include 1–100 topics per subject.');
    const topics=s.topics.map(label);
    check(new Set(topics.map(key)).size===topics.length,'Topics must be distinct within each subject.');
    return {name,topics};
  });
}

async function current(db,id){
  const row=await db.one(latest+' AND id=?',id);
  check(row,'Exam unavailable.',404);
  return JSON.parse(row.state);
}

export async function examForMock(db,id,revision,questions){
  if(id==null||id==='')return null;
  check(typeof id==='string','Choose a valid exam.');
  const exam=await current(db,id);
  check(!exam.archived,'Choose an active exam.');
  check(exam.revision===revision,'The syllabus changed. Reopen and save this draft again.',409);
  const subjects=new Map(exam.subjects.map(s=>[key(s.name),new Set(s.topics.map(key))]));
  check(questions.every(q=>subjects.get(key(q.subject))?.has(key(q.topic))),
    'Every selected question must match a subject and topic in the syllabus.');
  return exam;
}

export async function manageExams(db,user,method,path,body,now){
  check(user.role==='admin','Admin access required.',403);
  if(method==='GET'&&path==='/exams'){
    return (await db.all(latest+' ORDER BY changed DESC')).map(row=>JSON.parse(row.state));
  }
  const match=path.match(/^\/exams\/([a-f0-9-]+)$/);
  check(method==='POST'&&(match||path==='/exams'),'Unknown endpoint.',404);
  const previous=match?await current(db,match[1]):null;
  const conflict='Exam changed. Refresh and try again.';
  if(previous)check(previous.revision===body.revision,conflict,409);
  const exam={id:previous?.id??randomUUID(),revision:(previous?.revision??0)+1};
  if(body.action==='save'&&!previous?.archived){
    exam.name=label(body.name);
    exam.subjects=syllabus(body.subjects);
    exam.archived=false;
  }else{
    check(previous&&body.action===(previous.archived?'restore':'archive'),'Invalid exam action.');
    exam.name=previous.name;
    exam.subjects=previous.subjects;
    exam.archived=!previous.archived;
  }
  const inserted=await db.run(`INSERT INTO exam_versions(id,revision,actor,changed,state)
    VALUES (?,?,?,?,?) ON CONFLICT(id,revision) DO NOTHING`,
    exam.id,exam.revision,user.id,now,JSON.stringify(exam));
  check(inserted,conflict,409);
  return exam;
}
