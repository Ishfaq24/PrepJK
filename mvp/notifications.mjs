import {randomUUID} from 'node:crypto';
import {practice} from './practice.mjs';
import {istDay} from './progress.mjs';

const day=86400000;
function check(ok,status,message){
  if(!ok)throw Object.assign(Error(message),{status});
}

async function feed(db,owner,now,countOnly=false){
  const today=istDay(now);
  // No question can be due on its first day.
  const midnight=today*day-19800000;
  const prior=await db.one('SELECT id FROM attempts WHERE owner=? AND started<? LIMIT 1',owner,midnight);
  const due=prior?(await practice(db,owner,null,now)).due:0;
  const title=db.dialect==='postgres'?"state::jsonb->>'title'":"json_extract(state,'$.title')";
  const last=db.dialect==='postgres'?"state::jsonb->'messages'->-1->>'from'":"json_extract(state,'$.messages[#-1].from')";
  const rows=await db.all(`WITH notices(key_id,kind,title,detail,stamp) AS (
    SELECT 'post-'||id,'announcement',title,message,created FROM announcements WHERE expires>?
    UNION ALL
    SELECT (CASE WHEN starts<=? THEN 'live-' ELSE 'soon-' END)||id,
      CASE WHEN starts<=? THEN 'live' ELSE 'soon' END,${title},CAST(ends AS TEXT),starts
      FROM competitions WHERE starts<=? AND ends>?
    UNION ALL
    SELECT 'ticket-'||id||'-'||version,'support',${title},'',changed FROM support_tickets
      WHERE owner=? AND ${last}='admin'
    UNION ALL
    SELECT CAST(? AS TEXT),'daily','Daily practice','',CAST(? AS BIGINT)
      WHERE NOT EXISTS (SELECT 1 FROM daily_entries WHERE owner=? AND day_num=?)
    UNION ALL
    SELECT CAST(? AS TEXT),'revision','Revision due',CAST(? AS TEXT),CAST(? AS BIGINT)
      WHERE CAST(? AS INTEGER)>0
  ) SELECT ${countOnly?'COUNT(*) AS total':'n.*,r.notice AS seen'} FROM notices n
    LEFT JOIN notice_reads r ON r.owner=? AND r.notice=n.key_id
    ${countOnly?'WHERE r.notice IS NULL':'ORDER BY stamp DESC,key_id'}`,
    now,now,now,now+day,now,owner,'daily-'+today,today*day-19800000,owner,today,'revision-'+today,String(due),midnight,due,owner);
  if(countOnly)return Number(rows[0].total);
  return rows.map(r=>({id:r.key_id,kind:r.kind,title:r.title,detail:r.detail,at:Number(r.stamp),read:r.seen!=null}));
}

export const unread=(db,user,now)=>user.role==='student'?feed(db,user.id,now,true):0;

export async function notifications(db,user,method,body,now){
  if(user.role==='admin'){
    if(method==='GET')return {admin:true,items:await db.all('SELECT id,title,message,expires FROM announcements WHERE expires>? ORDER BY created DESC',now)};
    if(method==='POST'){
      const {title,message,days}=body;
      check(typeof title==='string'&&title.trim()&&title.length<=100&&typeof message==='string'&&message.trim()&&message.length<=1500&&Number.isInteger(days)&&days>=1&&days<=30,400,'Enter a title, message and duration of 1 to 30 days.');
      const id=randomUUID();
      await db.run('INSERT INTO announcements VALUES (?,?,?,?,?,?)',id,user.id,title.trim(),message.trim(),now,now+days*day);
      return {id};
    }
    check(method==='DELETE'&&typeof body.id==='string',400,'Select an announcement.');
    check(await db.run('UPDATE announcements SET expires=? WHERE id=? AND expires>?',now,body.id,now),409,'Announcement no longer active.');
    return {};
  }
  check(user.role==='student',403,'Student access required.');
  check(method==='GET'||method==='PUT',403,'Admin access required.');
  const items=await feed(db,user.id,now);
  if(method==='GET')return {admin:false,items};
  check(method==='PUT'&&Array.isArray(body.ids)&&body.ids.length<=200,400,'Select notifications.');
  const selected=new Set(body.ids);
  const updates=items.filter(i=>selected.has(i.id)&&!i.read);
  if(updates.length)await db.batch(updates.map(i=>['INSERT INTO notice_reads(owner,notice) VALUES (?,?) ON CONFLICT(owner,notice) DO NOTHING',user.id,i.id]));
  return {updated:updates.length};
}
