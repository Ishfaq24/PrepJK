import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrateSQLite,latest} from '../mvp/migrations.mjs';
import {exportRows,importRows,verify} from '../mvp/portable.mjs';
import {snapshot} from '../mvp/snapshot.mjs';

function fixture(t,path=':memory:'){
  const db=new DatabaseSync(path);
  t.after(()=>db.close());
  return db;
}
test('migration failure rolls back DDL and ledger, repeats are safe and future versions refused',t=>{
  const db=fixture(t);
  db.exec("CREATE TABLE attempts(id TEXT PRIMARY KEY,owner TEXT,started BIGINT,state TEXT,seq INTEGER); INSERT INTO attempts VALUES ('a','x',1,'invalid',0)");
  assert.throws(()=>migrateSQLite(db),/malformed JSON/);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='schema_migrations'").get(),undefined);
  db.exec("UPDATE attempts SET state='{}'");
  migrateSQLite(db);
  migrateSQLite(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n,latest);
  db.exec('INSERT INTO schema_migrations VALUES (999,1)');
  assert.throws(()=>migrateSQLite(db),/Unsupported/);
});

test('legacy snapshots upgrade on a separate copy and remove login and recovery credentials',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prepjk-legacy-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,'old.sqlite'),dest=join(dir,'new.sqlite');
  const db=new DatabaseSync(src);
  migrateSQLite(db);
  db.exec("DROP TABLE schema_migrations; INSERT INTO users VALUES ('u','a@example.org','s','h','student'); INSERT INTO sessions VALUES ('token','u',100); INSERT INTO recovery VALUES ('u','hash','salt')");
  db.close();
  snapshot(src,dest,true);
  const restored=new DatabaseSync(dest);
  try{
    verify(restored);
    assert.equal(restored.prepare('SELECT id FROM users').get().id,'u');
    for(const table of ['sessions','recovery'])assert.equal(restored.prepare('SELECT * FROM '+table).get(),undefined);
  }finally{restored.close();}
});

// Simulate PostgreSQL cursor and parameter conventions against disposable SQLite tables.
function adapter(db){
  let cursor;
  return {async query(sql,args=[]){
    if(sql.startsWith('DECLARE ')){cursor=db.prepare(sql.split(' CURSOR FOR ')[1]).all()[Symbol.iterator]();return {};}
    if(sql.startsWith('FETCH ')){
      const rows=[];
      while(rows.length<100){const next=cursor.next();if(next.done)break;rows.push(next.value);}
      return {rows};
    }
    if(sql.startsWith('CLOSE '))return {};
    if(sql.startsWith('INSERT '))return {rowCount:db.prepare(sql.replace(/\$\d+/g,'?')).run(...args).changes};
    const statement=db.prepare(sql);
    const fields=sql.includes('LIMIT 0')?db.prepare('PRAGMA table_info('+sql.split(' ')[3]+')').all():[];
    return {fields,rows:statement.all()};
  }};
}
test('portable transfer preserves 205 linked attempts across batches and omits credentials',async t=>{
  const src=fixture(t),copy=fixture(t),target=fixture(t);
  migrateSQLite(src);
  migrateSQLite(target);
  src.exec("INSERT INTO users VALUES ('u','a@example.org','s','h','student'); INSERT INTO sessions VALUES ('token','u',100); INSERT INTO recovery VALUES ('u','hash','salt')");
  for(let i=0;i<205;i++)src.prepare("INSERT INTO attempts VALUES (?,'u',?,'{}',0)").run(String(i),i);
  src.exec("INSERT INTO bookmarks VALUES ('u','key','204')");
  await exportRows(adapter(src),copy);
  await importRows(adapter(target),copy);
  verify(target);
  assert.equal(target.prepare('SELECT COUNT(*) AS n FROM attempts').get().n,205);
  assert.equal(target.prepare('SELECT attempt FROM bookmarks').get().attempt,'204');
  for(const table of ['sessions','recovery'])assert.equal(target.prepare('SELECT * FROM '+table).get(),undefined);
});

test('version 2 upgrade preserves sessions and indexes cleanup and revocation',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  migrateSQLite(db);
  db.exec(`DROP INDEX sessions_expiry;
    DROP INDEX sessions_owner;
    DELETE FROM schema_migrations WHERE version>=3;
    INSERT INTO users VALUES ('a','student@example.org','salt','hash','student');
    INSERT INTO sessions VALUES ('token','a',100);`);
  migrateSQLite(db);
  assert.equal(db.prepare('SELECT token FROM sessions').get().token,'token');
  for(const [where,index] of [['expires<=?', 'sessions_expiry'],['owner=?','sessions_owner']]){
    const plan=db.prepare('EXPLAIN QUERY PLAN DELETE FROM sessions WHERE '+where).get(1);
    assert.match(plan.detail,new RegExp(index));
  }
});

import {tablesAt} from '../mvp/migrations.mjs';

test('every versioned backup upgrades on a separate copy and verifies its original tables',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'prepjk-upgrade-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(let version=1;version<latest;version++){
    const file=join(dir,version+'.sqlite'),dest=file+'.restored';
    const src=new DatabaseSync(file);
    migrateSQLite(src);
    for(const name of tablesAt(latest).slice(tablesAt(version).length).reverse())src.exec('DROP TABLE '+name);
    src.prepare('DELETE FROM schema_migrations WHERE version>?').run(version);
    src.exec("INSERT INTO users VALUES ('u','test@example.org','s','h','student'); INSERT INTO attempts VALUES ('a','u',1,'{}',0)");
    if(version>=9)src.exec("INSERT INTO billing(id,owner,scope,label,amount,created,status) VALUES ('p','u','premium','Pass',19900,1,'pending')");
    try{
      snapshot(file,dest,true);
      const copy=new DatabaseSync(dest);
      try{
        verify(copy);
      assert.equal(copy.prepare('SELECT id FROM attempts').get().id,'a');
      assert.equal(copy.prepare('SELECT COUNT(*) n FROM billing').get().n,version>=9?1:0);
      }finally{copy.close();}
      assert.equal(src.prepare('SELECT MAX(version) v FROM schema_migrations').get().v,version);
      const portable=fixture(t);
      await exportRows(adapter(src),portable);
      verify(portable);
      const target=fixture(t);
      migrateSQLite(target);
      await importRows(adapter(target),src);
      assert.equal(target.prepare('SELECT id FROM attempts').get().id,'a');
    }finally{src.close();}
  }
});

test('damaged versioned backups fail instead of creating empty replacements',t=>{
  const db=fixture(t);
  migrateSQLite(db);
  db.exec('DROP TABLE discounts');
  assert.throws(()=>verify(db,true),/discounts/);
});
