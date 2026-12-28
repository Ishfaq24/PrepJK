import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';
import {tests} from '../src/questions.mjs';
import {startAttempt,submit,evaluate} from '../src/engine.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

// Pass an explicit temporary SQLite path. Never use the configured app database.
const dir=await mkdtemp(join(tmpdir(),'prepjk-audit-'));
const file=join(dir,'fixture.sqlite');
let db;
try{
  db=await database(file);
  const {session}=await service(db)('POST','/register',{email:'fixture@example.org',password:'synthetic student 123'});
  const {id}=await db.one('SELECT id FROM users');
  db.run('DROP TABLE schema_migrations'); // Simulate a pre-versioning database.
  const additions=['practice_goals','daily_entries'];
  for(const table of additions)db.run('DROP TABLE '+table);
  db.close(); db=undefined;
  db=await database(file);
  for(const table of additions)assert.deepEqual(db.all('SELECT * FROM '+table),[]);
  assert.equal(db.one('SELECT id FROM users').id,id);
  console.log('Additive upgrade passed on disposable SQLite.');
  let reads=0;
  const makeApi=()=>service({...db,one:(...args)=>{reads++;return db.one(...args);},all:(...args)=>{reads++;return db.all(...args);}});
  const attempt=submit(startAttempt(tests[0],1),2);
  attempt.result=evaluate(attempt.snapshot,attempt);
  const raw=JSON.stringify(attempt);
  console.log('Fixture questions',attempt.snapshot.questions.length,'bytes per attempt',Buffer.byteLength(raw));
  const output=[];
  for(let count=0;count<=500;count++){
    if(count)db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',String(count),id,count,raw);
    if(![0,100,500].includes(count))continue;
    for(const route of ['/dashboard','/progress','/practice']){
      const api=makeApi();
      reads=0;
      const start=performance.now();
      const {data}=await api('GET',route,{},session);
      const ms=Math.round(performance.now()-start);
      if(route==='/dashboard'){
        assert.equal(data.total,count);
        assert.equal(data.history.length,Math.min(count,20));
        // Four dashboard reads, two inbox reads and five revision eligibility reads for returning students.
        assert.equal(reads,count?11:6);
        if(count)assert.equal(data.history[0].score,attempt.result.score);
      }
      if(route==='/progress')assert.equal(data.trend.length,count);
      const firstReads=reads;
      reads=0;
      const repeat=performance.now();
      const again=await api('GET',route,{},session);
      const repeatMs=Math.round(performance.now()-repeat);
      assert.deepEqual(again.data,data);
      assert.equal(reads,firstReads);
      output.push({count,route,reads,ms,repeatMs,bytes:Buffer.byteLength(JSON.stringify(data))});
    }
  }
  console.table(output);
}finally{
  db?.close();
  await rm(dir,{recursive:true,force:true});
}

