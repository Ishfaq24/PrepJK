import {passes} from './billing.mjs';
import {randomUUID} from 'node:crypto';
import {published} from './mocks.mjs';
import {fields} from './ranking.mjs';

function check(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status});
}
const key=m=>m.id+':'+m.revision;
async function catalogue(db){
  const exams=(await db.all('SELECT state FROM exam_versions e WHERE revision=(SELECT MAX(revision) FROM exam_versions WHERE id=e.id)'))
    .map(r=>JSON.parse(r.state)).filter(e=>!e.archived);
  const active=new Set(exams.map(key));
  return (await published(db)).filter(m=>m.exam&&active.has(key(m.exam)))
    .map(({id,title,revision,minutes,exam})=>({id,title,revision,minutes,exam:{id:exam.id,name:exam.name,revision:exam.revision}}));
}

export async function courses(db,user,method,body,now){
  const admin=user.role==='admin';
  check(admin||user.role==='student','Student or admin access required.',403);
  if(method==='GET'){
    const rows=await db.all('SELECT * FROM courses ORDER BY changed DESC,id');
    const choices=await catalogue(db);
    const available=new Set(choices.map(key));
    const members=admin?await db.all('SELECT e.course,e.owner,e.joined,u.email FROM enrollments e JOIN users u ON e.owner=u.id ORDER BY joined DESC'):
      await db.all('SELECT course,joined FROM enrollments WHERE owner=?',user.id);
    const attempts=new Map();
    if(!admin&&members.length){
      const {test,revision,score}=fields(db.dialect==='postgres');
      const rows=await db.all(`SELECT id,${test} AS test_id,${revision} AS rev,${score} AS score FROM attempts WHERE owner=? ORDER BY started DESC,id`,user.id);
      for(const row of rows){
        const id=row.test_id+':'+row.rev;
        if(!attempts.has(id))attempts.set(id,{});
        const a=attempts.get(id);
        if(row.score==null)a.resume??=row.id;
        else if(!a.review){a.review=row.id;a.score=Number(row.score);}
      }
    }
    const active=admin?new Set():await passes(db,user.id,now);
    const items=[];
    for(const row of rows){
      const roster=members.filter(m=>m.course===row.id);
      const enrolled=!admin&&roster.length>0;
      if(!admin&&row.status!=='published'&&!(row.status==='closed'&&enrolled))continue;
      const course=JSON.parse(row.state);
      const locked=!admin&&!!course.premium&&!active.has('premium')&&!active.has(course.exam.id);
      const units=course.units.map(({lesson,...m})=>({...m,available:available.has(key(m)),
        ...(admin||enrolled&&!locked?{lesson}:{}),...(enrolled?attempts.get(key(m)):{})}));
      items.push({...course,id:row.id,status:row.status,version:row.version,units,enrolled,locked,
        ...(admin?{roster}:{}),completed:units.filter(u=>u.review).length});
    }
    return {admin,items,...(admin?{choices}:{})};
  }
  check(method==='POST','Unsupported action.',405);
  const {action,id,version}=body;
  if(!admin){
    check(['join','leave'].includes(action),'Admin access required.',403);
    check(typeof id==='string','Choose a course.');
    if(action==='leave'){
      await db.run('DELETE FROM enrollments WHERE course=? AND owner=?',id,user.id);
      return {};
    }
    const row=await db.one("SELECT state FROM courses WHERE id=? AND status='published'",id);
    check(row,'Enrollment is closed.',409);
    const course=JSON.parse(row.state);
    if(course.premium){
      const active=await passes(db,user.id,now);
      check(active.has('premium')||active.has(course.exam.id),'An active pass is required.',403);
    }
    const available=new Set((await catalogue(db)).map(key));
    check(JSON.parse(row.state).units.every(m=>available.has(key(m))),'Series needs an update.',409);
    check(await db.run("INSERT INTO enrollments SELECT id,?,? FROM courses WHERE id=? AND status='published' ON CONFLICT(course,owner) DO NOTHING",user.id,now,id),'Already enrolled or closed. Refresh the list.',409);
    return {};
  }
  if(action==='remove'){
    check(typeof id==='string'&&typeof body.owner==='string','Select an enrollment.');
    await db.run('DELETE FROM enrollments WHERE course=? AND owner=?',id,body.owner);
    return {};
  }
  const previous=typeof id==='string'?await db.one('SELECT * FROM courses WHERE id=?',id):null;
  if(id!==undefined)check(previous&&previous.version===version,'Course changed. Refresh before editing.',409);
  let state=previous&&JSON.parse(previous.state),status='draft';
  if(action==='save'){
    check(!previous||previous.status==='draft','Only drafts can be edited.');
    check(typeof body.title==='string'&&body.title.trim()&&body.title.length<=120,'Enter a course title.');
    check(Array.isArray(body.units)&&body.units.length&&body.units.length<=30,'Choose 1 to 30 tests.');
    const options=new Map((await catalogue(db)).map(m=>[key(m),m]));
    const used=new Set();
    const units=body.units.map(u=>{
      const m=options.get(u?.mock);
      check(m&&!used.has(m.id),'Choose distinct current published tests.');
      used.add(m.id);
      check(typeof u.lesson==='string'&&u.lesson.length<=2000,'Limit each lesson to 2,000 characters.');
      const {exam,...test}=m;
      return {...test,lesson:u.lesson.trim()};
    });
    const exam=options.get(body.units[0].mock).exam;
    check(body.units.every(u=>key(options.get(u.mock).exam)===key(exam)),'Use a single exam and syllabus version.');
    state={title:body.title.trim(),exam,units,premium:body.premium===true};
  }else if(action==='publish'&&previous&&previous.status!=='published'){
    const current=new Set((await catalogue(db)).map(key));
    check(state.units.every(m=>current.has(key(m))),'Update unavailable tests before publishing.',409);
    status='published';
  }else if(action==='close'&&previous?.status==='published')status='closed';
  else check(false,'Invalid course action.');
  const course=id??randomUUID();
  if(!previous)await db.run('INSERT INTO courses VALUES (?,?,1,?,?,?)',course,user.id,status,now,JSON.stringify(state));
  else check(await db.run('UPDATE courses SET version=version+1,status=?,changed=?,state=? WHERE id=? AND version=?',status,now,JSON.stringify(state),course,version),'Course changed. Refresh.',409);
  return {id:course};
}
