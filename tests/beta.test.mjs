import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {beta} from '../mvp/beta.mjs';

test('beta participation, day seven eligibility, feedback replacement and withdrawal',async t=>{
 const db=await database(':memory:');
 t.after(()=>db.close());
 const student={id:'u',role:'student'},admin={role:'admin'};
 db.run("INSERT INTO users VALUES ('u','a@example.org','s','h','student')");
 const day=86400000,now=day*15;
 const stats=time=>beta(db,admin,'GET',{},time);
 const call=(method,body={})=>beta(db,student,method,body,now);
 await assert.rejects(call('POST'),{status:400});
 await assert.rejects(call('PUT',{interest:'yes',issue:'none'}),{status:409});
 await assert.rejects(beta(db,admin,'DELETE',{},now),{status:403});
 await assert.rejects(beta(db,{role:'author'},'GET',{},now),{status:403});
 await call('POST',{consent:true});
 assert.equal((await stats(now)).issues.unanswered,1);
 await call('PUT',{interest:'yes',issue:'crash'});
 await call('PUT',{interest:'no',issue:'content'});
 await assert.rejects(call('PUT',{interest:'invalid',issue:'none'}),{status:400});
 for(const [i,started] of [now-1,now+1,now+7*day].entries())
   db.run('INSERT INTO attempts VALUES (?,?,?,?,0)',String(i),'u',started,JSON.stringify({submittedAt:i===2?null:started+1}));
 assert.equal((await stats(now+7*day)).eligible,0);
 const result=await stats(now+8*day);
 assert.deepEqual([result.members,result.activated,result.started,result.completed,result.returned,result.eligible],[1,1,2,1,1,1]);
 assert.equal(result.interests.no,1);
 assert.equal(result.issues.crash,0);
 assert.equal(result.issues.content,1);
 assert.ok(!JSON.stringify(result).includes('owner'));
 await call('DELETE');
 assert.equal((await stats(now+8*day)).members,0);
 assert.equal(db.one('SELECT COUNT(*) AS n FROM attempts').n,3);
});
