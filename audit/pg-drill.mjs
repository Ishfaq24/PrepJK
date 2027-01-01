import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {postgresPool} from '../mvp/postgres.mjs';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {backupPostgres,restorePostgres} from '../mvp/portable.mjs';
import {backupName,checkBackup} from '../mvp/snapshot.mjs';
import {compareRows} from './restore-ci.mjs';

export async function drill(url,api){
 const targetUrl=new URL('/prepjk_restored',url).href;
 const dir=await mkdtemp(join(tmpdir(),'prepjk-drill-'));
 const source=await postgresPool(url),target=await postgresPool(targetUrl);
 try{
   const credentials={email:'load0@example.org',password:'Synthetic-only-123'};
   const {session}=await api('POST','/login',credentials);
   const {data:a}=await api('POST','/attempts',{testId:'demo-mock'},session);
   const path='/attempts/'+a.id;
   const {data:saved}=await api('PUT',path,{seq:a.seq,index:1,responses:{q1:1,q2:0},review:['q2']},session);
   await source.query("INSERT INTO recovery SELECT id,'fixture',salt FROM users LIMIT 1");
   const file=join(dir,backupName(Date.now()));
   const start=performance.now();
   await backupPostgres(url,file);
   const check=checkBackup(dir);
   const backed=performance.now();
   await source.query('CREATE DATABASE prepjk_restored');
   await restorePostgres(targetUrl,file);
   await compareRows(source,target);
   await assert.rejects(restorePostgres(targetUrl,file),/empty public schema/);
   await compareRows(source,target);
   const db=await database(null,targetUrl);
   try{
     const restored=service(db);
     await assert.rejects(restored('GET',path,{},session),{status:401});
     const auth=await restored('POST','/login',credentials);
     const dashboard=await restored('GET','/dashboard',{},auth.session);
     const open=dashboard.data.history.find(item=>item.id===a.id);
     assert.deepEqual(open.progress,{question:2,total:24,answered:2});
     const {data:resume}=await restored('GET',path,{},auth.session);
     for(const field of ['responses','index','review','deadline','seq'])
       assert.deepEqual(resume[field],saved[field]);
     const {data:result}=await restored('POST',path+'/submit',{seq:resume.seq},auth.session);
     assert.equal(result.result.score,0.75);
     const counts=await db.one("SELECT count(*) AS total FROM attempts WHERE state::jsonb->'result'->>'score'='95'");
     assert.equal(Number(counts.total),400);
     const recoveryMs=Math.ceil(performance.now()-backed);
     assert.ok(recoveryMs<=3600000);
     console.log('Restore verified',{backupMs:Math.ceil(backed-start),recoveryMs,ageSeconds:check.ageSeconds,
       accounts:(await db.one('SELECT COUNT(*) AS n FROM users')).n,completed:400,resumed:1});
   }finally{await db.close();}
 }finally{
   await Promise.all([source.end(),target.end(),rm(dir,{recursive:true,force:true})]);
 }
}
