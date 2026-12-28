export const VERSION=2;
export function startAttempt(test,now=Date.now()){
 if(!validTest(test)||!Number.isFinite(now))throw Error('Invalid test');
 return {version:VERSION,snapshot:structuredClone(test),testId:test.id,revision:test.revision,startedAt:now,deadline:now+test.minutes*60000,responses:{},review:[],index:0,submittedAt:null};
}
export const isExpired=(a,now=Date.now())=>now>=a.deadline;
export const remaining=(a,now=Date.now())=>Math.max(0,Math.ceil((a.deadline-now)/1000));
export function canEdit(a,now=Date.now()){return a.submittedAt===null&&!isExpired(a,now);}
export function answer(a,test,id,option,now=Date.now()){
 if(!canEdit(a,now))return a;
 const q=a.snapshot.questions.find(q=>q.id===id);
 if(!q||(option!==null&&(!Number.isInteger(option)||option<0||option>=q.options.length)))return a;
 const responses={...a.responses};if(option===null)delete responses[id];else responses[id]=option;
 return {...a,responses};
}
export function toggleReview(a,id,now=Date.now()){if(!canEdit(a,now)||!a.snapshot.questions.some(q=>q.id===id))return a;return {...a,review:a.review.includes(id)?a.review.filter(x=>x!==id):[...a.review,id]};}
export const submit=(a,now=Date.now())=>a.submittedAt!==null?a:{...a,submittedAt:Math.min(now,a.deadline)};
export function evaluate(test,a){
 test=a.snapshot;
 let correct=0,incorrect=0,unanswered=0;const subjects=Object.create(null);
 const rows=test.questions.map(q=>{
 const chosen=a.responses[q.id];const state=chosen===undefined?'unanswered':chosen===q.correct?'correct':'incorrect';
 if(state==='correct')correct++;else if(state==='incorrect')incorrect++;else unanswered++;
 const s=subjects[q.subject]??={total:0,correct:0,incorrect:0,unanswered:0};s.total++;s[state]++;
 return {q,chosen,state};
 });
 const score=Math.round((correct*test.marks-incorrect*test.penalty)*100)/100;
 return {correct,incorrect,unanswered,score,max:test.questions.length*Math.round(test.marks*100)/100,accuracy:correct+incorrect?Math.round(correct/(correct+incorrect)*100):0,subjects,rows};
}
function validTest(t) {
 if (!t || typeof t.id !== 'string' || !Number.isInteger(t.revision) ||
     typeof t.title !== 'string' || !Number.isFinite(t.minutes) || t.minutes <= 0 ||
     !Number.isFinite(t.marks) || t.marks <= 0 || !Number.isFinite(t.penalty) || t.penalty < 0 ||
     !Array.isArray(t.questions) || !t.questions.length) return false;
 const ids = new Set();
 for (const q of t.questions) {
   if (!q || ![q.id,q.prompt,q.subject,q.explanation].every(v=>typeof v==='string' && v.trim()) ||
       ids.has(q.id) || q.id in Object.prototype || !Array.isArray(q.options) ||
       q.options.length < 2 || !q.options.every(v=>typeof v==='string' && v.trim()) ||
       !Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) return false;
   ids.add(q.id);
 }
 return true;
}

export function navigate(a,index,now=Date.now()) {
 if (!canEdit(a,now) || !Number.isInteger(index) || index<0 || index>=a.snapshot.questions.length) return a;
 return {...a,index};
}

export function restore(raw,tests) {
 try {
   const a=JSON.parse(raw);
   if (a.version===1) {
     const original=tests.find(t=>t.id===a.testId && t.revision===a.revision);
     if (!original) return null;
     a.snapshot=structuredClone(original);
     a.version=VERSION;
   }
   const t=a.snapshot;
   if (a.version!==VERSION || !validTest(t) || t.id!==a.testId || t.revision!==a.revision ||
       !Number.isFinite(a.startedAt) || a.deadline!==a.startedAt+t.minutes*60000 ||
       !Number.isInteger(a.index) || !t.questions[a.index] ||
       !a.responses || typeof a.responses!=='object' || Array.isArray(a.responses) ||
       !Array.isArray(a.review) || new Set(a.review).size!==a.review.length ||
       (a.submittedAt!==null && (!Number.isFinite(a.submittedAt) ||
        a.submittedAt<a.startedAt || a.submittedAt>a.deadline))) return null;
   const options=new Map(t.questions.map(q=>[q.id,q.options.length]));
   for (const [id,v] of Object.entries(a.responses)) {
     if (!options.has(id) || !Number.isInteger(v) || v<0 || v>=options.get(id)) return null;
   }
   if (a.review.some(id=>!options.has(id))) return null;
   return a;
 } catch { return null; }
}
