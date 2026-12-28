import test from 'node:test';
import assert from 'node:assert/strict';
import {service} from '../mvp/service.mjs';
import {database} from '../mvp/database.mjs';

async function setup(t){
 const db=await database(':memory:');
 t.after(()=>db.close());
 let now=1000;
 const clock=()=>now;
 const credentials=name=>({email:name+'@example.org',password:'Test-pass-12345'});
 const api=service(db,clock);
 async function account(name){
   const {session}=await api('POST','/register',credentials(name));
   return async(method,path,body)=>(await api(method,path,body,session)).data;
 }
 let adminSession=(await api('POST','/register',credentials('admin'))).session;
 const admin=async(method,path,body)=>(await api(method,path,body,adminSession)).data;
 const student=await account('student'),other=await account('other');
 db.run("UPDATE users SET role='admin' WHERE email='admin@example.org'");
 const gated=service(db,clock,{inviteOnly:true});
 return {admin,student,other,expire:async()=>{
   now+=604800000;
   adminSession=(await gated('POST','/login',credentials('admin'))).session;
 },register:(name,invite)=>gated('POST','/register',{...credentials(name),invite})};
}
test('invitation gate, revocation, expiry, rollback and concurrent redemption',async t=>{
 const {admin,student,expire,register}=await setup(t);
 const issue=()=>admin('POST','/invitations',{});
 await assert.rejects(student('POST','/invitations',{}),{status:403});
 await assert.rejects(register('missing'),{status:400});
 const revoked=await issue();
 await admin('DELETE','/invitations',{id:revoked.id});
 await assert.rejects(register('revoked',revoked.code),{status:409});
 const expired=await issue();
 await expire();
 await assert.rejects(register('expired',expired.code),{status:409});
 const {code}=await issue();
 await assert.rejects(register('student',code),{status:409});
 const results=await Promise.allSettled([register('first',code),register('second',code)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const list=await admin('GET','/invitations');
 assert.deepEqual(list.map(i=>i.status).sort(),['expired','revoked','used']);
 assert.ok(!JSON.stringify(list).includes(code));
});
test('support threads are private, versioned and reopenable',async t=>{
 const {admin,student,other}=await setup(t);
 const call=(who,method='GET',body)=>who(method,'/support',body);
 const {id}=await call(student,'POST',{title:'Exam',message:'Help'});
 const reply={id,version:1,action:'reply',message:'Please refresh'};
 assert.equal((await call(other)).tickets.length,0);
 await assert.rejects(call(other,'PUT',reply),{status:404});
 await call(admin,'PUT',reply);
 await assert.rejects(call(student,'PUT',reply),{status:409});
 await call(student,'PUT',{id,version:2,action:'resolve'});
 await call(student,'PUT',{...reply,version:3,message:'More help'});
 const [ticket]=(await call(admin)).tickets;
 assert.equal(ticket.status,'open');
 assert.equal(ticket.messages.length,4);
});
