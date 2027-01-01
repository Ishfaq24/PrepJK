import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,openSync,closeSync,unlinkSync,linkSync,renameSync,rmSync} from 'node:fs';
import {dirname} from 'node:path';
import {postgresPool} from './postgres.mjs';
import {latest,tablesAt,migrateSQLite,migratePostgres} from './migrations.mjs';

function sourceTables(versions,allowOlder){
  if(!versions.length||versions.length>latest||(!allowOlder&&versions.length!==latest)||
    versions.some((r,i)=>r.version!==i+1))throw Error('Unexpected migration history.');
  return tablesAt(versions.length);
}

export function verify(db,allowOlder=false){
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||
     db.prepare('PRAGMA foreign_key_check').get())throw Error('Database integrity check failed.');
  const versions=db.prepare('SELECT version FROM schema_migrations ORDER BY version').all();
  const tables=sourceTables(versions,allowOlder);
  for(const table of tables)db.prepare('SELECT * FROM '+table+' LIMIT 0').all();
  return tables;
}

async function transaction(url,begin,work){
  const pool=await postgresPool(url);
  try{
    const client=await pool.connect();
    try{
      await client.query(begin);
      await client.query('SET LOCAL search_path TO public');
      await work(client);
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}
    finally{client.release();}
  }finally{await pool.end();}
}

export async function exportRows(client,db){
  const source=await client.query('SELECT version FROM schema_migrations ORDER BY version');
  const tables=sourceTables(source.rows,true);
  migrateSQLite(db);
  db.exec('BEGIN');
  try{
    for(const table of tables){
      if(table==='sessions'||table==='recovery')continue;
      const columns=db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
      const insert=db.prepare('INSERT INTO '+table+' VALUES ('+columns.map(()=>'?').join(',')+')');
      await client.query('DECLARE backup_rows CURSOR FOR SELECT '+columns.join(',')+' FROM '+table);
      for(;;){
        const {rows}=await client.query('FETCH 100 FROM backup_rows');
        for(const row of rows)insert.run(...columns.map(key=>row[key]));
        if(rows.length<100)break;
      }
      await client.query('CLOSE backup_rows');
    }
    verify(db);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

export function publishBackup(temp,file){
  try{linkSync(temp,file);}
  catch(error){
    if(process.platform!=='win32'||!['EPERM','ENOSYS','ENOTSUP'].includes(error.code))throw error;
    // Some Windows filesystems forbid hard links. Reserve exclusively before replacing our placeholder.
    closeSync(openSync(file,'wx',0o600));
    try{renameSync(temp,file);}
    catch(failure){unlinkSync(file);throw failure;}
  }
}

export async function backupPostgres(url,file){
  mkdirSync(dirname(file),{recursive:true});
  const temp=file+'.partial-'+randomUUID();
  closeSync(openSync(temp,'wx',0o600));
  try{
    const db=new DatabaseSync(temp);
    try{
      await transaction(url,'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',client=>exportRows(client,db));
    }finally{db.close();}
    publishBackup(temp,file); // Publish only after commit, without overwriting an existing file.
  }finally{rmSync(temp,{force:true});}
}

export async function importRows(client,db){
  const tables=verify(db,true);
  for(const table of tables){
    if(table==='sessions'||table==='recovery')continue;
    const {fields}=await client.query('SELECT * FROM '+table+' LIMIT 0');
    const names=fields.map(f=>f.name);
    const read=db.prepare('SELECT rowid AS position,'+names.join(',')+' FROM '+table+' WHERE rowid>? ORDER BY rowid LIMIT 100');
    let batch=[],count=0;
    async function flush(){
      const args=[];
      const values=batch.map(row=>'('+names.map(name=>'$'+args.push(row[name])).join(',')+')');
      const result=await client.query('INSERT INTO '+table+' ('+names.join(',')+') VALUES '+values.join(','),args);
      if(result.rowCount!==batch.length)throw Error('Incomplete restore.');
      count+=batch.length;
      batch=[];
    }
    let position=0;
    for(;;){
      batch=read.all(position);
      if(!batch.length)break;
      position=batch.at(-1).position;
      await flush();
    }
    if(count!==db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n)throw Error('Source count mismatch.');
    const check=await client.query('SELECT COUNT(*) AS n FROM '+table);
    if(Number(check.rows[0].n)!==count)throw Error('Restore count mismatch.');
  }
}

export async function restorePostgres(url,file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('BEGIN');
    verify(db,true);
    await transaction(url,'BEGIN',async client=>{
      await client.query('SELECT pg_advisory_xact_lock(73291001)');
      const existing=await client.query("SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace LIMIT 1");
      if(existing.rows.length)throw Error('Restore requires an empty public schema.');
      await migratePostgres(client);
      await importRows(client,db);
    });
  }finally{db.close();}
}
