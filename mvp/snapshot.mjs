import {migrateSQLite} from './migrations.mjs';
import {verify,backupPostgres,restorePostgres} from './portable.mjs';
import {DatabaseSync} from 'node:sqlite';
import {resolve,dirname} from 'node:path';
import {mkdirSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function snapshot(source,destination,restore=false){
  const input=new DatabaseSync(source,{readOnly:true});
  let created=false;
  try{
    const legacy=!input.prepare("SELECT 1 FROM sqlite_master WHERE name='schema_migrations'").get();
    if(legacy){
      for(const table of ['users','sessions','attempts','question_versions','mock_versions','profiles','recovery','bookmarks'])
        input.prepare('SELECT * FROM '+table+' LIMIT 0').all();
    }else verify(input,true);
    mkdirSync(dirname(destination),{recursive:true});
    closeSync(openSync(destination,'wx',0o600));
    created=true;
    input.prepare('VACUUM INTO ?').run(destination);
    const output=new DatabaseSync(destination);
    try{
      migrateSQLite(output);
      output.exec('DELETE FROM sessions');
      if(restore)output.exec('DELETE FROM recovery');
      verify(output);
    }finally{output.close();}
  }catch(error){
    if(created)unlinkSync(destination);
    throw error;
  }finally{input.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,file,target]=process.argv.slice(2);
  const {DATABASE_URL,RESTORE_DATABASE_URL,SQLITE_FILE}=process.env;
  const live=SQLITE_FILE||'prepjk.sqlite';
  const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
  async function backup(){
    const destination=resolve(file||'backups/prepjk-'+stamp()+'.sqlite');
    if(DATABASE_URL)await backupPostgres(DATABASE_URL,destination);
    else snapshot(resolve(live),destination);
    console.log('Verified backup at '+destination);
  }
  try{
    if(mode==='backup')await backup();
    else if(mode==='watch'&&!file){
      const {setTimeout:delay}=await import('node:timers/promises');
      for(;;){await backup();await delay(86400000);}
    }else if(mode==='restore'&&file){
      const destination=resolve(target||'restored-'+stamp()+'.sqlite');
      snapshot(resolve(file),destination,true);
      console.log('Verified SQLite restore at '+destination);
    }else if(mode==='restore-pg'&&file&&RESTORE_DATABASE_URL&&RESTORE_DATABASE_URL!==DATABASE_URL){
      await restorePostgres(RESTORE_DATABASE_URL,resolve(file));
      console.log('Restored into the separate PostgreSQL target.');
    }else throw Error('Invalid arguments');
  }catch{
    console.error('Database operation failed. Check the snapshot, schema version, destination and connection settings. PostgreSQL restore requires a separate RESTORE_DATABASE_URL with an empty public schema.');
    process.exitCode=1;
  }
}
