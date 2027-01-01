import assert from 'node:assert/strict';
import {papers} from './beta-papers.mjs';
import {checkAnswer} from './answer-check.mjs';

// Prompt edits changed two generated IDs. Keep the original history on upgraded banks.
export const priorIds=new Map([
  ['d97c5d87-2642-4fc8-a237-fa5be5a55bab','9065a0d6-7b02-42d9-ab60-6cba76662c00'],
  ['eeb01636-8e80-42ef-af11-473e384ae9f6','4368bc24-5651-4202-a4e6-1ff6c0a84a72']
]);

export function queueCorrections(db){
  db.exec('BEGIN IMMEDIATE');
  try{
    const rows=db.prepare('SELECT id,revision,event,state FROM question_versions ORDER BY revision').all();
    const latest=new Map(rows.map(row=>[row.id,row]));
    const insert=db.prepare('INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,2,?,?,?,?)');
    const now=Date.now(),fixed=[];
    for(const {id,revision,...question} of papers().flatMap(p=>p.questions)){
      const original=priorIds.get(id)??id;
      const row=latest.get(original);
      if(!row||row.event!=='beta-import'||row.revision!==1)continue;
      const item=JSON.parse(row.state);
      if(!checkAnswer(item.question)?.issue)continue;
      assert(original===id||!latest.has(id),'Both versions exist. Resolve duplicate before correcting.');
      assert(item.id===original&&item.revision===1&&item.status==='approved'&&!item.reviewer&&!item.rights);
      assert(item.question.subject===question.subject&&item.question.topic===question.topic&&item.question.source===question.source);
      assert(original!==id||item.question.prompt===question.prompt&&question.prompt.includes('eagles')&&item.question.options.includes('seing'));
      assert.equal(checkAnswer(question)?.issue,null);
      const next={id:original,revision:2,author:item.author,status:'review',question};
      insert.run(original,item.author,now,'beta-auto-correction',JSON.stringify(next));
      fixed.push(original);
    }
    db.exec('COMMIT');
    return fixed;
  }catch(error){
    db.exec('ROLLBACK');
    throw error;
  }
}
