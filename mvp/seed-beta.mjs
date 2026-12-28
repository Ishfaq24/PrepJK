import assert from 'node:assert/strict';
import {database} from './database.mjs';
import {papers} from './beta-papers.mjs';
import {published,compose} from './mocks.mjs';
import {answer,startAttempt,evaluate,submit} from '../src/engine.mjs';

const mocks=papers();
for(const mock of mocks){
  for(const [offset,score] of [[0,120],[1,-30]]){
    let attempt=startAttempt(mock);
    for(const q of mock.questions)attempt=answer(attempt,mock,q.id,(q.correct+offset)%4);
    assert.equal(evaluate(mock,submit(attempt)).score,score);
  }
}
const local=process.argv.includes('--sqlite');
if(!local&&!process.env.DATABASE_URL?.trim())throw Error('Configure DATABASE_URL or specify --sqlite.');
const db=await database(undefined,local?undefined:process.env.DATABASE_URL);
try{
  // Audit the CLI import separately from human accounts. This identifier
  // cannot pass the login email validator and carries no staff permissions.
  const actor='system:beta-import';
  const now=Date.now(),writes=[];
  for(const mock of mocks){
    const old=await db.one('SELECT state FROM mock_versions WHERE id=? AND revision=1',mock.id);
    if(old){
      assert.deepEqual(JSON.parse(old.state),mock,'Beta version differs. Refusing to overwrite.');
      continue;
    }
    for(const {id,revision,...question} of mock.questions){
      const state={id,revision,author:actor,status:'approved',question};
      writes.push(['INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?)',
        id,revision,actor,now,'beta-import',JSON.stringify(state)]);
    }
    writes.push(['INSERT INTO mock_versions(id,revision,status,actor,changed,state) VALUES (?,?,?,?,?,?)',
      mock.id,1,mock.status,actor,now,JSON.stringify(mock)]);
  }
  if(writes.length){
    const existing=await db.one('SELECT email,role FROM users WHERE id=?',actor);
    if(existing)assert(existing.email===actor && existing.role==='system','Import identity conflict.');
    const setup=existing?[]:[[
      "INSERT INTO users(id,email,salt,hash,role) VALUES (?,?,'disabled','disabled','system')",actor,actor
    ]];
    await db.batch([...setup,...writes]);
  }
  console.log(local?'SQLite':'PostgreSQL',writes.length,'rows inserted');
  const live=await published(db);
  for(const mock of mocks){
    const saved=live.find(m=>m.id===mock.id);
    assert.deepEqual(saved,mock,'Published version has changed or was withdrawn.');
    const rebuilt=await compose(db,{...mock,ids:mock.questions.map(q=>q.id)});
    assert.deepEqual(rebuilt.questions,saved.questions,'Question bank has changed.');
    console.log(saved.title,saved.questions.length);
  }
}finally{await db.close();}
