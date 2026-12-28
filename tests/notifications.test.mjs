import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../mvp/database.mjs';
import {service} from '../mvp/service.mjs';

async function setup(t){
 const db=await database(':memory:');
 t.after(()=>db.close());
 let now=100000;
 const api=service(db,()=>now);
 async function account(name){
   const {session}=await api('POST','/register',{email:name+'@example.org',password:'Synthetic-pass-123'});
   return async(method='GET',body={},path='/notifications')=>(await api(method,path,body,session)).data;
 }
 const admin=await account('admin'),a=await account('a'),b=await account('b');
 db.run("UPDATE users SET role='admin' WHERE email='admin@example.org'");
 db.run('UPDATE sessions SET expires=?',200000000);
 return {db,admin,a,b,set:n=>now=n};
}

test('announcement permissions, per-student reads, expiry and withdrawal',async t=>{
 const {a,b,admin,set}=await setup(t);
 const body={title:'Exam news',message:'New mock available',days:1};
 await assert.rejects(a('POST',body),{status:403});
 await assert.rejects(admin('POST',{...body,days:31}),{status:400});
 const {id}=await admin('POST',body);
 const ids=(await a()).items.map(i=>i.id);
 assert.equal(ids.length,2);
 assert.equal((await a('PUT',{ids})).updated,2);
 assert.equal((await a('PUT',{ids})).updated,0);
 assert.equal((await a('GET',{},'/dashboard')).unread,0);
 assert.equal((await b('GET',{},'/dashboard')).unread,2);
 await admin('DELETE',{id});
 assert.equal((await b()).items.length,1);
 await admin('POST',body);
 set(86500000);
 assert.equal((await admin()).items.length,0);
 assert.deepEqual((await a()).items.map(i=>i.kind),['daily']);
});

test('support updates stay private and daily prompt clears when started',async t=>{
 const {a,b,admin}=await setup(t);
 const {id}=await a('POST',{title:'Issue',message:'Private'},'/support');
 await admin('PUT',{id,version:1,action:'reply',message:'Answer'},'/support');
 const ticket=(await a()).items.find(i=>i.kind==='support');
 assert.ok(ticket);
 assert.equal((await b()).items.some(i=>i.kind==='support'),false);
 assert.equal((await b('PUT',{ids:[ticket.id]})).updated,0);
 await a('POST',{mode:'daily'},'/practice');
 assert.deepEqual((await a()).items.map(i=>i.kind),['support']);
});

test('upcoming and live reminders are distinct and never include the paper',async t=>{
 const {a,db,set}=await setup(t);
 db.run("INSERT INTO competitions SELECT 'event','draft',1,90000000,91000000,id,? FROM users WHERE role='admin'",JSON.stringify({title:'Test',questions:['secret']}));
 assert.equal((await a()).items.length,1);
 set(3600000);
 const item=(await a()).items.find(i=>i.kind==='soon');
 assert.ok(item);
 assert.ok(!JSON.stringify(item).includes('secret'));
 await a('PUT',{ids:[item.id]});
 set(90000000);
 assert.equal((await a()).items.find(i=>i.kind==='live').read,false);
 set(91000000);
 assert.deepEqual((await a()).items.map(i=>i.kind),['daily']);
});

test('revision reminders are private, match practice and clear after review',async t=>{
 const {a,b,set}=await setup(t);
 const request=(path,body,method=body?'POST':'GET')=>a(method,body,path);
 async function finish(id){
   const path='/attempts/'+id;
   const attempt=await request(path);
   const saved=await request(path,{index:0,seq:attempt.seq,review:[],responses:{[attempt.questions[0].id]:0}},'PUT');
   await request(path+'/submit',{seq:saved.seq});
 }
 await finish((await request('/attempts',{testId:'demo-mock'})).id);
 assert.equal((await a()).items.some(i=>i.kind==='revision'),false);
 set(66600000);
 const reminder=(await a()).items.find(i=>i.kind==='revision');
 assert.equal(reminder.detail,'1');
 assert.equal((await request('/progress')).study.reviews.due,1);
 assert.equal((await request('/practice')).due,1);
 assert.equal((await b()).items.some(i=>i.kind==='revision'),false);
 await a('PUT',{ids:[reminder.id]});
 assert.equal((await a()).items.find(i=>i.kind==='revision').read,true);
 await finish((await request('/practice',{mode:'revision'})).id);
 assert.equal((await a()).items.some(i=>i.kind==='revision'),false);
});
