import {migrateSQLite} from './migrations.mjs';
import {publishBackup,verify,backupPostgres,restorePostgres} from './portable.mjs';
import {DatabaseSync} from 'node:sqlite';
import {resolve,dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {rmSync,readdirSync,mkdirSync,openSync,closeSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const backupName=now=>'prepjk-'+new Date(now).toISOString().replace(/[:.]/g,'-')+'.sqlite';
export function checkBackup(dir,now=Date.now()){
  const pattern=/^prepjk-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.sqlite$/;
  const name=readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&pattern.test(e.name))
    .map(e=>e.name).sort().at(-1);
  if(!name)throw Error('No completed backup found.');
  const started=Date.parse(name.replace(pattern,'$1:$2:$3.$4Z'));
  if(!Number.isFinite(started)||backupName(started)!==name||started>now)throw Error('Invalid backup timestamp.');
  if(now-started>900000)throw Error('Newest backup is older than 15 minutes.');
  const db=new DatabaseSync(join(dir,name),{readOnly:true});
  try{
    verify(db);
    for(const table of ['sessions','recovery'])
      if(db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get())throw Error('Backup contains temporary credentials.');
    return {name,ageSeconds:Math.ceil((now-started)/1000)};
  }finally{db.close();}
}

export function snapshot(source,destination){
  const temp=destination+'.partial-'+randomUUID();
  const input=new DatabaseSync(source,{readOnly:true});
  let created=false;
  try{
    const legacy=!input.prepare("SELECT 1 FROM sqlite_master WHERE name='schema_migrations'").get();
    if(legacy){
      for(const table of ['users','sessions','attempts','question_versions','mock_versions','profiles','recovery','bookmarks'])
        input.prepare('SELECT * FROM '+table+' LIMIT 0').all();
    }else verify(input,true);
    mkdirSync(dirname(destination),{recursive:true});
    closeSync(openSync(temp,'wx',0o600));
    created=true;
    input.prepare('VACUUM INTO ?').run(temp);
    const output=new DatabaseSync(temp);
    try{
      migrateSQLite(output);
      output.exec('DELETE FROM sessions');
      output.exec('DELETE FROM recovery');
      verify(output);
    }finally{output.close();}
    publishBackup(temp,destination);
  }finally{
    input.close();
    if(created)rmSync(temp,{force:true});
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,file,target]=process.argv.slice(2);
  const {DATABASE_URL,RESTORE_DATABASE_URL,SQLITE_FILE}=process.env;
  const live=SQLITE_FILE||'prepjk.sqlite';
  const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
  async function backup(){
    const destination=resolve(file||join('backups',backupName(Date.now())));
    if(DATABASE_URL)await backupPostgres(DATABASE_URL,destination);
    else snapshot(resolve(live),destination);
    console.log('Verified backup at '+destination);
  }
  try{
    if(mode==='backup')await backup();
    else if(mode==='check')console.log('Verified backup',checkBackup(resolve(file||'backups')));
    else if((mode==='watch'||mode==='frequent')&&!file){
      const {setTimeout:delay}=await import('node:timers/promises');
      for(;;){
        const start=performance.now();
        await backup();
        if(mode==='frequent')checkBackup(resolve('backups'));
        await delay(mode==='watch'?86400000:Math.max(1000,600000-(performance.now()-start)));
      }
    }else if(mode==='restore'&&file){
      const destination=resolve(target||'restored-'+stamp()+'.sqlite');
      snapshot(resolve(file),destination);
      console.log('Verified SQLite restore at '+destination);
    }else if(mode==='restore-pg'&&file&&RESTORE_DATABASE_URL&&RESTORE_DATABASE_URL!==DATABASE_URL){
      await restorePostgres(RESTORE_DATABASE_URL,resolve(file));
      console.log('Restored into the separate PostgreSQL target.');
    }else throw Error('Invalid arguments');
  }catch(error){
    if(mode==='check')console.error('Backup check failed:',error.message);
    else console.error('Database operation failed. Check the snapshot, schema version, destination and connection settings. PostgreSQL restore requires a separate RESTORE_DATABASE_URL with an empty public schema.');
    process.exitCode=1;
  }
}
