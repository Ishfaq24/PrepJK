import {database} from './database.mjs';

const [email,role]=process.argv.slice(2);
async function main(){
  const list=email==='list' && !role;
  if(!list && (!email||!['author','reviewer','admin','student'].includes(role))){
    console.error('Usage: npm run role -- registered-email author|reviewer|admin|student');
    console.error('Find registered emails with npm run role -- list');
    return 1;
  }
  const db=await database(undefined,process.env.DATABASE_URL);
  try{
    if(list){
      const accounts=await db.all('SELECT email,role FROM users ORDER BY email');
      if(accounts.length)console.table(accounts);
      else console.log('No accounts found. Create an account in the MVP first.');
      return 0;
    }
    const address=email.trim().toLowerCase();
    const account=await db.one('SELECT id,role FROM users WHERE email=?',address);
    if(!account){
      console.error('No account found for '+address+'. No roles changed.');
      console.error('Run npm run role -- list to find your registered email or create an account in the MVP.');
      return 1;
    }
    if(account.role===role){
      console.log('Role is already assigned.');
      return 0;
    }
    await db.batch([
      ['UPDATE users SET role=? WHERE id=? AND role=?',role,account.id,account.role],
      ['DELETE FROM sessions WHERE owner=?',account.id]
    ],true);
    console.log('Assigned '+role+' to '+address+'. Sign in again.');
    return 0;
  }finally{await db.close();}
}
process.exitCode=await main();

