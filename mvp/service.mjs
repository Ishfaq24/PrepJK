import {billing} from './billing.mjs';
import {courses} from './courses.mjs';
import {notifications,unread} from './notifications.mjs';
import {invitations,registerInvited,support} from './access.mjs';
import {beta} from './beta.mjs';
import {ranking} from './ranking.mjs';
import {attemptHistory} from './history.mjs';
import {platformStats,manageUsers} from './admin.mjs';
import {practice,practicePool,selectPractice,focusPlans} from './practice.mjs';
import {competitions} from './competitions.mjs';
import {accountAction} from './account.mjs';
import {reports,annotations} from './reports.mjs';
import {istDay,questionKey,summarize,studyPlan} from './progress.mjs';
import {manageExams} from './exams.mjs';
import {manageMocks,published} from './mocks.mjs';
import {bank} from './bank.mjs';
import {randomBytes,randomUUID,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {tests} from '../src/questions.mjs';
import {startAttempt,submit,evaluate,isExpired,restore} from '../src/engine.mjs';

const derive=promisify(scrypt);
const digest=s=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('hex');
function check(ok,status=400,message='Invalid request'){
  if(!ok) throw Object.assign(new Error(message),{status});
}

export function service(db,clock=Date.now,{inviteOnly=false,gateway=null}={}){
  const authRequests=new Map();
  let nextSweep=0;
  async function request(method,path,body={},token='',ip='local'){
    const route=method+' '+path;
    check(body && typeof body==='object' && !Array.isArray(body));
    if(['POST /register','POST /login','POST /reset','POST /password','POST /recovery'].includes(route)){
      const now=clock(),cutoff=now-60000;
      if(now>=nextSweep){
        for(const [key,times] of authRequests)if(times.at(-1)<=cutoff)authRequests.delete(key);
        nextSweep=now+60000;
      }
      const recent=(authRequests.get(ip)||[]).filter(t=>t>cutoff);
      if(recent.length>=15||(!recent.length&&!authRequests.has(ip)&&authRequests.size>=10000)){
        const retryAfter=Math.max(1,Math.ceil(((recent[0]??now)-cutoff)/1000));
        throw Object.assign(Error('Try again in '+retryAfter+' seconds.'),{status:429,retryAfter});
      }
      authRequests.set(ip,[...recent,now]);
    }
    if(route==='GET /registration')return {data:{inviteOnly}};
    if(route==='GET /ready'){
      await db.one('SELECT id FROM attempts LIMIT 1');
      return {data:{status:'ready'}};
    }
    if(route==='POST /reset')return accountAction(db,null,route,body);
    if(route==='POST /register'||route==='POST /login'){
      const {email,password}=body;
      check(typeof email==='string' && email.length<=254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
        && typeof password==='string' && password.length>=12 && password.length<=256,400,'Enter a valid email and a password of 12 to 256 characters.');
      const address=email.toLowerCase();
      let user=await db.one('SELECT * FROM users WHERE email=?',address);
      const salt=user?.salt??secret();
      const hash=await derive(password,salt,64);
      if(route==='POST /register'){
        const id=randomUUID();
        if(inviteOnly||body.invite){
          await registerInvited(db,body.invite,clock(),id,address,salt,hash.toString('hex'));
        }else{
        const inserted=await db.run("INSERT INTO users VALUES (?,?,?,?,'student') ON CONFLICT(email) DO NOTHING",id,address,salt,hash.toString('hex'));
        check(inserted,409,'Account already registered. Sign in with this email.');
        }
        user={id,email:address,role:'student'};
      }else check(user && timingSafeEqual(hash,Buffer.from(user.hash,'hex')),401,'Invalid credentials.');
      const session=secret();
      await db.run('DELETE FROM sessions WHERE expires<=?',clock());
      const created=await db.run('INSERT INTO sessions(token,owner,expires) SELECT ?,id,? FROM users WHERE id=? AND salt=?',digest(session),clock()+86400000,user.id,salt);
      check(created,401,'Sign in again.');
      return {session,data:{email:user.email,role:user.role}};
    }
    const user=await db.one('SELECT u.id,u.email,u.role FROM users u JOIN sessions s ON s.owner=u.id WHERE s.token=? AND s.expires>?',digest(token),clock());
    check(user,401,'Please sign in.');
    if(['GET /profile','PUT /profile','POST /password','POST /recovery'].includes(route)){
      return accountAction(db,user,route,body);
    }
    if(path==='/admin/users'){
      check(user.role==='admin',403,'Admin access required.');
      return {data:await manageUsers(db,user,method,body,clock())};
    }
    if(route==='GET /admin/stats'){
      check(user.role==='admin',403,'Admin access required.');
      return {data:await platformStats(db,clock())};
    }
    if(route==='POST /logout-all'){
      await db.run('DELETE FROM sessions WHERE owner=?',user.id);
      return {session:'',data:{}};
    }
    if(route==='POST /logout'){
      await db.run('DELETE FROM sessions WHERE token=?',digest(token));
      return {session:'',data:{}};
    }
    if(path==='/bank'||path.startsWith('/bank/')){
      return {data:await bank(db,user,method,path,body,clock())};
    }
    if(path==='/exams'||path.startsWith('/exams/')){
      return {data:await manageExams(db,user,method,path,body,clock())};
    }
    if(path==='/mocks'||path.startsWith('/mocks/')){
      return {data:await manageMocks(db,user,method,path,body,clock())};
    }
    if(path==='/competitions'||path.startsWith('/competitions/')){
      return {data:await competitions(db,user,method,path,body,clock())};
    }
    if(path==='/invitations')return {data:await invitations(db,user,method,body,clock())};
    if(path==='/billing')return {data:await billing(db,user,method,body,clock(),gateway)};
    if(path==='/courses')return {data:await courses(db,user,method,body,clock())};
    if(path==='/notifications')return {data:await notifications(db,user,method,body,clock())};
    if(path==='/support')return {data:await support(db,user,method,body,clock())};
    if(path==='/beta')return {data:await beta(db,user,method,body,clock())};
    const owner=user.id;
    const board=path.match(/^\/rankings\/([a-f0-9-]+)$/);
    if(method==='GET'&&board)return {data:await ranking(db,user,board[1])};
    if(route==='GET /practice')return {data:await practice(db,owner,null,clock())};
    if(route==='POST /practice'){
      check(['daily','adaptive','revision','focus'].includes(body.mode));
      if(body.mode==='focus')check(typeof body.focus==='string'&&body.focus.startsWith('['));
      return {data:await practice(db,owner,body.mode,clock(),body.focus)};
    }
    async function bookmarks(){
      const rows=await db.all('SELECT question_key,attempt FROM bookmarks WHERE owner=?',owner);
      return new Map(rows.map(row=>[row.question_key,row.attempt]));
    }
    async function read(id,action='read'){
      for(let retry=0;retry<4;retry++){
        const row=await db.one('SELECT state,seq FROM attempts WHERE id=? AND owner=?',id,owner);
        check(row,404,'Attempt unavailable.');
        let a=JSON.parse(row.state);
        const now=clock();
        let seq=row.seq;
        if(a.submittedAt===null && ((action!=='read'&&action!=='summary')||isExpired(a,now))){
          // Optional client telemetry must never block a save, affect marks or extend the deadline.
          if((action==='save'||action==='submit')&&body.seq===seq&&Array.isArray(body.timeMs)&&
             body.timeMs.length===a.snapshot.questions.length&&body.timeMs.every(n=>Number.isSafeInteger(n)&&n>=0)){
            const times=body.timeMs.map((n,i)=>Math.max(n,a.timeMs?.[i]??0));
            if(times.reduce((sum,n)=>sum+n,0)<=Math.min(now,a.deadline)-a.startedAt)a.timeMs=times;
          }
          if(action==='submit'||isExpired(a,now)){
            if(action==='submit'&&!isExpired(a,now))check(body.seq===seq,409,'Attempt changed. Reopen it before submitting.');
            a=submit(a,now);
            a.finishReason=isExpired(a,now)?'expired':'manual';
            a.result=JSON.parse(JSON.stringify(evaluate(a.snapshot,a)));
            a.result.rows.forEach((row,i)=>{if(a.timeMs?.[i])row.timeMs=a.timeMs[i];});
          }else{
            check(body.seq===seq,409,'Attempt changed. Reopen it before editing.');
            const {responses,review,index}=body;
            a=restore(JSON.stringify({...a,responses,review,index}),[]);
            check(a);
          }
          // Compare and swap so a stale write cannot undo a submission.
          const changed=await db.run('UPDATE attempts SET state=?,seq=seq+1 WHERE id=? AND owner=? AND seq=?',JSON.stringify(a),id,owner,seq);
          if(!changed)continue;
          seq++;
        }
        const {title,questions}=a.snapshot;
        if(a.competition&&a.result&&now<a.deadline){
          return {id,seq,title,submittedAt:a.submittedAt,deadline:a.deadline,waiting:true};
        }
        const summary={id,seq,title,deadline:a.deadline,submittedAt:a.submittedAt,score:a.result?.score,max:a.result?.max};
        if(action==='summary')return summary;
        if(action==='progress')return {id,title,startedAt:a.startedAt,deadline:a.deadline,submittedAt:a.submittedAt,result:a.result,
          mockKey:!a.practice&&!a.competition&&a.snapshot.id?JSON.stringify([a.snapshot.id,a.snapshot.revision??1]):null};
        const saved=a.result?await bookmarks():null;
        const bookmarked=saved?questions.filter(q=>saved.has(questionKey(q))).map(q=>q.id):[];
        const submitted=a.result?new Set((await db.all('SELECT question_key FROM report_events WHERE owner=? AND revision=1',owner)).map(row=>row.question_key)):null;
        const reported=submitted?questions.filter(q=>submitted.has(questionKey(q))).map(q=>q.id):[];
        return {...summary,startedAt:a.startedAt,timeMs:a.timeMs,...(a.result?{marking:{marks:a.snapshot.marks,penalty:a.snapshot.penalty},
          elapsedSeconds:Math.max(0,Math.floor((a.submittedAt-a.startedAt)/1000))}:{}),rankable:!!a.result&&!a.practice&&!a.competition&&user.role==='student',bookmarked,reported,corrections:a.result?await annotations(db,a.result.rows):[],now,index:a.index,responses:a.responses,review:a.review,
          questions:questions.map(({id,prompt,options,subject,format,context,responseType})=>({id,prompt,options,subject,...(format?{format,context,responseType}:{})})),result:a.result};
      }
      check(false,409,'Reopen this attempt.');
    }
    if(path==='/reports'||path.startsWith('/reports/')){
      return {data:await reports(db,user,method,path,body,clock(),read)};
    }
    if(route==='PUT /goal'){
      const {target}=body;
      check(Number.isInteger(target)&&target>=1&&target<=300,400,'Choose a whole number from 1 to 300.');
      await db.run('INSERT INTO practice_goals(owner,target) VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET target=excluded.target',owner,target);
      return {data:{target}};
    }
    if(route==='GET /progress'||route==='GET /progress/today'){
      const rows=await attemptHistory(db,owner);
      const attempts=[];
      for(const {id,a,title} of rows){
        if(a.competition&&clock()<a.deadline)continue;
        if(a.result)attempts.push({id,title,startedAt:a.startedAt,deadline:a.deadline,mockKey:a.mockKey,submittedAt:a.submittedAt,result:a.result});
        else if(isExpired(a,clock()))attempts.push(await read(id,'progress'));
      }
      const brief=route==='GET /progress/today';
      const data=brief?{}:summarize(attempts,await bookmarks());
      const goal=await db.one('SELECT target FROM practice_goals WHERE owner=?',owner);
      const now=clock(),mocks=await published(db);
      data.study=studyPlan(attempts,brief?[]:[...mocks,...tests],now,goal?.target);
      const pool=await practicePool(db,now,mocks);
      data.focus=focusPlans(pool,attempts,now).slice(0,3).map(({questions,...summary})=>summary);
      const {due,overdue,missedDue,upcoming,daily:quiz}=selectPractice(pool,attempts,now);
      if(brief){
        const {daily,target,streak,best,week}=data.study;
        const taken=rows.some(({a})=>a.practice==='daily'&&istDay(a.startedAt)===istDay(now));
        return {data:{daily,target,streak,best,week:week[0],due,quizCount:taken?0:quiz.length,focus:data.focus[0]??null}};
      }
      data.study.reviews={due,overdue,missedDue,upcoming};
      const entries=[...data.missed,...data.saved];
      const notes=new Map((await annotations(db,entries)).map(n=>[n.key,n]));
      for(const entry of entries){
        const note=notes.get(questionKey(entry.q));
        if(note)entry.q={...entry.q,correct:note.correct,explanation:note.explanation,corrected:true};
      }
      return {data};
    }
    if(route==='PUT /bookmarks'){
      check(typeof body.attempt==='string'&&typeof body.saved==='boolean');
      const a=await read(body.attempt,'progress');
      check(a.result,409,'Submit the test before bookmarking questions.');
      const row=a.result.rows.find(r=>r.q.id===body.question);
      check(row,404,'Question unavailable.');
      const key=questionKey(row.q);
      if(body.saved){
        await db.run('INSERT INTO bookmarks(owner,question_key,attempt) VALUES (?,?,?) ON CONFLICT(owner,question_key) DO NOTHING',owner,key,a.id);
      }else{
        await db.run('DELETE FROM bookmarks WHERE owner=? AND question_key=?',owner,key);
      }
      return {data:{saved:body.saved}};
    }
    if(route==='GET /dashboard'||route.startsWith('GET /history/')){
      const first=route==='GET /dashboard';
      const cursor=path.match(/^\/history\/(\d{1,16})\/([a-zA-Z0-9_-]{1,128})$/);
      check(first||(cursor&&Number.isSafeInteger(Number(cursor[1]))),400,'Invalid history cursor.');
      const pageSize=20,pg=db.dialect==='postgres';
      const open=pg?"(state::jsonb->>'submittedAt') IS NULL":"json_extract(state,'$.submittedAt') IS NULL";
      // Select keys before reading snapshots. Pin outstanding drafts on the first page.
      const keys=`WITH page AS (
        SELECT id,started FROM attempts WHERE owner=? ${first?'':'AND (started,id)<(?,?)'}
        ORDER BY started DESC,id DESC LIMIT ${pageSize+1}
      ), selected AS (
        SELECT id,started,1 AS paged FROM page
        ${first?`UNION ALL SELECT id,started,0 FROM attempts WHERE owner=? AND ${open}
          AND id NOT IN (SELECT id FROM page ORDER BY started DESC,id DESC LIMIT ${pageSize})`:''}
      )`;
      const projection=pg
        ? `json_build_array(doc->'snapshot'->'title',doc->'deadline',doc->'submittedAt',
            doc->'result'->'score',doc->'result'->'max',doc->'competition',
            CASE WHEN doc->>'submittedAt' IS NULL THEN json_build_array(doc->'index',
              jsonb_array_length(doc->'snapshot'->'questions'),
              (SELECT count(*) FROM jsonb_object_keys(doc->'responses'))) END)`
        : `json_array(json_extract(doc,'$.snapshot.title'),json_extract(doc,'$.deadline'),json_extract(doc,'$.submittedAt'),
            json_extract(doc,'$.result.score'),json_extract(doc,'$.result.max'),json_extract(doc,'$.competition'),
            CASE WHEN json_extract(doc,'$.submittedAt') IS NULL THEN json_array(json_extract(doc,'$.index'),
              json_array_length(doc,'$.snapshot.questions'),(SELECT count(*) FROM json_each(doc,'$.responses'))) END)`;
      const sql=`${keys}, docs AS MATERIALIZED (
        SELECT a.id,a.seq,a.started,s.paged,a.state${pg?'::jsonb':''} AS doc
        FROM selected s JOIN attempts a ON a.id=s.id WHERE a.owner=?
      ) SELECT id,seq,started,paged,${projection} AS summary FROM docs
        ORDER BY paged DESC,started DESC,id DESC`;
      const rows=await db.all(sql,...(first?[owner,owner,owner]:[owner,Number(cursor[1]),cursor[2],owner]));
      let next=null;
      if(rows[pageSize]?.paged){
        const last=rows[pageSize-1];
        next='/history/'+last.started+'/'+last.id;
        rows.splice(pageSize,1);
      }
      const history=[];
      const now=clock();
      for(const {id,seq,summary} of rows){
        const [title,deadline,submittedAt,score,max,competition,progress]=Array.isArray(summary)?summary:JSON.parse(summary);
        if(submittedAt===null&&isExpired({deadline},now)){
          // Finalization needs the full state and the existing concurrency checks.
          history.push(await read(id,'summary'));
          continue;
        }
        const item={id,seq,title,deadline,submittedAt};
        if(submittedAt===null&&progress){
          const [index,total,answered]=progress;
          item.progress={question:index+1,total,answered};
        }
        history.push(competition&&submittedAt!==null&&now<deadline
          ? {...item,waiting:true}
          : {...item,score:score??undefined,max:max??undefined});
      }
      if(!first)return {data:{history,next}};
      const profile=await db.one(`SELECT display_name,target_exam,total FROM
        (SELECT COUNT(*) AS total FROM attempts WHERE owner=?) counts
        LEFT JOIN profiles ON profiles.owner=?`,owner,owner);
      return {data:{accountId:owner,unread:await unread(db,user,clock()),email:user.email,role:user.role,name:profile?.display_name,target:profile?.target_exam,history,next,total:Number(profile.total),tests:[...await published(db),...tests].map(({id,revision,status,title,minutes,questions,marks,penalty,exam})=>({id,revision,exam,sample:status!=='published',title,minutes,count:questions.length,marks,penalty}))}};
    }
    if(route==='POST /attempts'){
      const test=tests.find(t=>t.id===body.testId)??(await published(db)).find(t=>t.id===body.testId);
      if(test?.status==='published')check(body.revision===test.revision,409,'Mock updated. Refresh My tests before starting.');
      check(test);
      const a=startAttempt(test,clock()),id=randomUUID();
      await db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',id,owner,a.startedAt,JSON.stringify(a));
      return {data:await read(id)};
    }
    const match=path.match(/^\/attempts\/([a-f0-9-]+)(\/submit)?$/);
    check(match && (match[2]?method==='POST':['GET','PUT'].includes(method)),404,'Unknown endpoint.');
    return {data:await read(match[1],match[2]?'submit':method==='PUT'?'save':'read')};
  }
  return request;
}

