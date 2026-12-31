import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {postgresPool} from '../mvp/postgres.mjs';
import {tables} from '../mvp/migrations.mjs';
import {backupPostgres,restorePostgres} from '../mvp/portable.mjs';

export async function compareRows(source,target,names=tables){
 for(const table of names){
   const query='SELECT * FROM '+table+' AS t ORDER BY to_jsonb(t)::text';
   const expected=['sessions','recovery'].includes(table)?[]:(await source.query(query)).rows;
   const actual=(await target.query(query)).rows;
   if(!isDeepStrictEqual(actual,expected))throw Error('Restore mismatch in '+table);
   if(['users','attempts'].includes(table)&&!actual.length)throw Error('Missing fixtures in '+table);
 }
}

async function rehearse(){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
 const base='postgresql://prepjk_ci:disposable_ci_only@127.0.0.1:5432/';
 const source=await postgresPool(base+'prepjk_ci');
 const target=await postgresPool(base+'prepjk_restored');
 const dir=await mkdtemp(join(tmpdir(),'prepjk-drill-'));
 const file=join(dir,'backup.sqlite');
 try{
   await source.query('CREATE DATABASE prepjk_restored');
   await source.query("INSERT INTO sessions SELECT 'excluded-session',id,0 FROM users LIMIT 1");
   const start=performance.now();
   await backupPostgres(base+'prepjk_ci',file);
   const backed=performance.now();
   await restorePostgres(base+'prepjk_restored',file);
   await compareRows(source,target);
   const restored=performance.now();
   await assert.rejects(restorePostgres(base+'prepjk_restored',file),/empty public schema/);
   await compareRows(source,target);
   console.log('Restore verified',{tables:tables.length,backupMs:Math.ceil(backed-start),restoreAndCompareMs:Math.ceil(restored-backed)});
 }finally{
   await Promise.all([source.end(),target.end(),rm(dir,{recursive:true,force:true})]);
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await rehearse();
