import {gkReference} from './gk-reference.mjs';
import {priorIds} from './beta-corrections.mjs';
import {gkDrafts} from './gk-drafts.mjs';
import assert from 'node:assert/strict';
import {database} from './database.mjs';
import {papers} from './beta-papers.mjs';
import {pathToFileURL} from 'node:url';
import {answer,startAttempt,evaluate,submit} from '../src/engine.mjs';

export async function importDrafts(db,actor){
  const mocks=papers();
  for(const mock of mocks){
    for(const [offset,score] of [[0,120],[1,-30]]){
      let attempt=startAttempt(mock);
      for(const q of mock.questions)attempt=answer(attempt,mock,q.id,(q.correct+offset)%4);
      assert.equal(evaluate(mock,submit(attempt)).score,score);
    }
  }

  const gk=gkDrafts();
  for(const q of gk){
    const ref=gkReference(q.prompt);
    assert(ref&&ref.section===q.subject&&ref.source===q.source&&ref.answer===q.options[q.correct],
      'GK draft changed. Check its source and syllabus mapping before import.');
  }
  mocks.push({questions:gk});
  const user=await db.one('SELECT role FROM users WHERE id=?',actor);
  assert(['author','admin'].includes(user?.role),'Specify an existing author or administrator ID.');
  const now=Date.now(),writes=[];
  const existing=new Map((await db.all("SELECT id,state FROM question_versions WHERE revision=1 OR (revision=2 AND event='beta-auto-correction') ORDER BY revision")).map(row=>[row.id,row.state]));
  for(const mock of mocks){
    for(const {id,revision,...question} of mock.questions){
      const legacy=priorIds.get(id);
      const key=legacy&&existing.has(legacy)?legacy:id;
      if(existing.has(key)){
        assert(key===id||!existing.has(id),'Duplicate legacy question. Import cancelled.');
        assert.deepEqual(JSON.parse(existing.get(key)).question,question,'Existing question differs. Import cancelled.');
        continue;
      }
      const state={id,revision,author:actor,status:'draft',question};
      writes.push(['INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?)',
        id,revision,actor,now,'beta-import',JSON.stringify(state)]);
    }
  }
  if(writes.length)await db.batch(writes);
  return writes.length;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const local=process.argv.includes('--sqlite');
  const actor=process.argv.find(arg=>arg.startsWith('--author='))?.slice(9);
  if(!actor)throw Error('Provide --author=<user-id> to assign drafts for review.');
  if(!local&&!process.env.DATABASE_URL?.trim())throw Error('Configure DATABASE_URL or specify --sqlite.');
  const db=await database(undefined,local?undefined:process.env.DATABASE_URL);
  try{console.log(await importDrafts(db,actor),'drafts inserted. No mocks published.');}
  finally{await db.close();}
}
