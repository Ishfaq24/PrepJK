import {randomUUID,randomBytes,createHash} from 'node:crypto';

function check(ok,status,message){
  if(!ok)throw Object.assign(Error(message),{status});
}
const hash=value=>createHash('sha256').update(value).digest('hex');

export async function registerInvited(db,code,now,id,email,salt,passwordHash){
  check(typeof code==='string'&&/^[a-f0-9]{32}$/.test(code),400,'Enter a valid invitation code.');
  try{
    await db.batch([
      ["UPDATE invitations SET status='used' WHERE digest=? AND expires>? AND status='open'",hash(code),now],
      ["INSERT INTO users VALUES (?,?,?,?,'student')",id,email,salt,passwordHash]
    ],true);
  }catch(error){
    if(error.status===409||error.code==='23505'||error.errcode===2067)check(false,409,'Invitation unavailable or email already registered.');
    throw error;
  }
}

export async function invitations(db,user,method,body,now){
  check(user.role==='admin',403,'Admin access required.');
  if(method==='GET'){
    const rows=await db.all('SELECT id,expires,status FROM invitations ORDER BY expires DESC');
    return rows.map(r=>({...r,expires:Number(r.expires),status:r.status==='open'&&r.expires<=now?'expired':r.status}));
  }
  if(method==='POST'){
    const code=randomBytes(16).toString('hex'),id=randomUUID();
    await db.run("INSERT INTO invitations VALUES (?,?,?,?, 'open')",id,hash(code),user.id,now+604800000);
    return {code,id};
  }
  check(method==='DELETE'&&typeof body.id==='string',400,'Select an invitation.');
  check(await db.run("UPDATE invitations SET status='revoked' WHERE id=? AND status='open'",body.id),409,'Refresh invitations.');
  return {};
}

export async function support(db,user,method,body,now){
  const admin=user.role==='admin';
  check(admin||user.role==='student',403,'Student or admin access required.');
  const scope=admin?'':' AND owner=?',args=admin?[]:[user.id];
  if(method==='GET'){
    const rows=await db.all('SELECT id,version,state FROM support_tickets WHERE 1=1'+scope+' ORDER BY changed DESC',...args);
    return {admin,tickets:rows.map(r=>({id:r.id,version:r.version,...JSON.parse(r.state)}))};
  }
  const message=typeof body.message==='string'?body.message.trim():'';
  check(message.length<=1500,400,'Keep messages under 1,501 characters.');
  const entry={from:user.role,message,at:now};
  if(method==='POST'){
    check(!admin,403,'Students create tickets.');
    check(message&&typeof body.title==='string'&&body.title.trim()&&body.title.length<=100,400,'Enter a title and message.');
    const id=randomUUID();
    await db.run('INSERT INTO support_tickets VALUES (?,?,?,1,?)',id,user.id,now,JSON.stringify({title:body.title.trim(),status:'open',messages:[entry]}));
    return {id};
  }
  check(method==='PUT'&&typeof body.id==='string',400,'Select a ticket.');
  const row=await db.one('SELECT state FROM support_tickets WHERE id=?'+scope,body.id,...args);
  check(row,404,'Ticket unavailable.');
  const ticket=JSON.parse(row.state);
  if(body.action==='resolve'){
    check(ticket.status!=='resolved',409,'Already resolved.');
    ticket.status='resolved';
  }else{
    check(body.action==='reply'&&message,400,'Enter a reply.');
    ticket.status=admin?'answered':'open';
  }
  ticket.messages.push({...entry,action:body.action});
  check(Number.isInteger(body.version)&&await db.run('UPDATE support_tickets SET state=?,changed=?,version=version+1 WHERE id=? AND version=?'+scope,JSON.stringify(ticket),now,body.id,body.version,...args),409,'This ticket changed. Refresh before replying.');
  return {id:body.id};
}
