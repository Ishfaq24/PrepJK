import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {database} from '../mvp/database.mjs';
import {backupName,checkBackup,snapshot} from '../mvp/snapshot.mjs';

test('backup check ignores partial files and rejects missing, future, stale and corrupt snapshots',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'backup-check-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const now=Date.UTC(2027,0,1),name=backupName(now);
 const live=join(dir,'live.sqlite');
 const db=await database(live);
 await db.close();
 await writeFile(join(dir,name+'.partial-test'),'incomplete');
 assert.throws(()=>checkBackup(dir,now),/No completed/);
 snapshot(live,join(dir,name));
 assert.deepEqual(checkBackup(dir,now+900000),{name,ageSeconds:900});
 assert.throws(()=>checkBackup(dir,now-1),/timestamp/);
 assert.throws(()=>checkBackup(dir,now+900001),/15 minutes/);
 await writeFile(join(dir,backupName(now+1)),'corrupt');
 assert.throws(()=>checkBackup(dir,now+1),/database/);
});

test('check refuses temporary credentials and snapshots exclude them',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'backup-auth-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const now=Date.now(),live=join(dir,backupName(now));
 const db=await database(live);
 try{
   await db.run("INSERT INTO users VALUES ('id','sample@example.org','salt','hash','student')");
   await db.run("INSERT INTO recovery VALUES ('id','code','salt')");
 }finally{await db.close();}
 assert.throws(()=>checkBackup(dir,now),/temporary credentials/);
 snapshot(live,join(dir,backupName(now+1)));
 assert.equal(checkBackup(dir,now+1).ageSeconds,0);
});

test('frequent watcher creates an immediately checkable backup on startup',async t=>{
 const cwd=await mkdtemp(join(tmpdir(),'backup-watch-'));
 const live=join(cwd,'live.sqlite');
 const db=await database(live);
 await db.close();
 const script=fileURLToPath(new URL('../mvp/snapshot.mjs',import.meta.url));
 const options={cwd,windowsHide:true,env:{...process.env,DATABASE_URL:'',SQLITE_FILE:live}};
 const check=()=>spawnSync(process.execPath,[script,'check'],{...options,encoding:'utf8',timeout:10000});
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 assert.equal(check().status,1);
 const child=spawn(process.execPath,[script,'frequent'],{...options,timeout:10000});
 const exit=once(child,'exit');
 try{
   const output=await Promise.race([once(child.stdout,'data'),exit]);
   assert.match(String(output[0]),/Verified backup at/);
   const result=check();
   assert.equal(result.status,0,result.stderr);
   assert.match(result.stdout,/Verified backup/);
 }finally{
   child.kill();
   await exit;
 }
});
