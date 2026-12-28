import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=value=>typeof value==='string'&&value.length>=12&&value.length<=256;
function requireValue(ok,message){
  if(!ok)throw Object.assign(new Error(message),{status:400});
}

export async function accountAction(db,user,route,body){
  if(route==='GET /profile'||route==='PUT /profile'){
    if(route==='PUT /profile'){
      const {name,target}=body;
      requireValue(typeof name==='string'&&name.length<=80&&typeof target==='string'&&target.length<=120,
        'Use up to 80 characters for your name and 120 for your exam.');
      await db.run(`INSERT INTO profiles(owner,display_name,target_exam) VALUES (?,?,?)
        ON CONFLICT(owner) DO UPDATE SET display_name=excluded.display_name,target_exam=excluded.target_exam`,
        user.id,name.trim(),target.trim());
    }
    const profile=await db.one('SELECT display_name,target_exam FROM profiles WHERE owner=?',user.id);
    const recovery=await db.one('SELECT r.owner FROM recovery r JOIN users u ON u.id=r.owner AND u.salt=r.salt WHERE r.owner=?',user.id);
    return {data:{email:user.email,role:user.role,name:profile?.display_name??'',target:profile?.target_exam??'',hasCode:!!recovery}};
  }

  const resetting=route==='POST /reset';
  const invalid='Invalid email or recovery code.';
  let account,codeHash;
  if(resetting){
    requireValue(typeof body.email==='string'&&typeof body.code==='string'&&body.code.trim().length===32,invalid);
    codeHash=digest(body.code.trim());
    account=await db.one(`SELECT u.id,u.salt FROM users u JOIN recovery r ON r.owner=u.id
      WHERE u.email=? AND r.code_hash=? AND r.salt=u.salt`,body.email.trim().toLowerCase(),codeHash);
    requireValue(account,invalid);
  }else{
    account=await db.one('SELECT id,salt,hash FROM users WHERE id=?',user.id);
    requireValue(valid(body.current)&&timingSafeEqual(await derive(body.current,account.salt,64),Buffer.from(account.hash,'hex')),
      'Current password is incorrect.');
    if(route==='POST /recovery'){
      const code=randomBytes(16).toString('hex');
      const issued=await db.run(`INSERT INTO recovery(owner,code_hash,salt)
        SELECT id,?,salt FROM users WHERE id=? AND salt=?
        ON CONFLICT(owner) DO UPDATE SET code_hash=excluded.code_hash,salt=excluded.salt`,
        digest(code),account.id,account.salt);
      requireValue(issued,'Sign in again.');
      return {data:{code}};
    }
    requireValue(body.password!==body.current,'Choose a different password.');
  }
  requireValue(valid(body.password),'Use 12 to 256 characters for the new password.');
  const salt=randomBytes(32).toString('hex');
  const hash=(await derive(body.password,salt,64)).toString('hex');
  // Only the request that replaced this salt may revoke sessions and consume the code.
  const update=['UPDATE users SET salt=?,hash=? WHERE id=? AND salt=?',salt,hash,account.id,account.salt];
  if(resetting){
    update[0]+=' AND EXISTS (SELECT 1 FROM recovery WHERE owner=? AND code_hash=? AND salt=?)';
    update.push(account.id,codeHash,account.salt);
  }
  await db.batch([update,
    ['DELETE FROM sessions WHERE owner IN (SELECT id FROM users WHERE id=? AND salt=?)',account.id,salt],
    ['DELETE FROM recovery WHERE owner IN (SELECT id FROM users WHERE id=? AND salt=?)',account.id,salt]]);
  requireValue(await db.one('SELECT id FROM users WHERE id=? AND salt=?',account.id,salt),resetting?invalid:'Sign in again.');
  return {session:'',data:{changed:true}};
}

