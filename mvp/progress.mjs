// The original sample bank used stable q1–q24 IDs without topic metadata.
const sampleTopics={
  q1:'Percentages',q2:'Number series',q3:'Memory',q4:'Verb tenses',
  q5:'Pipes and cisterns',q6:'Syllogisms',q7:'Computer fundamentals',q8:'Vocabulary',
  q9:'Linear equations',q10:'Directions',q11:'Databases',q12:'Subject–verb agreement',
  q13:'Averages',q14:'Classification',q15:'Computer fundamentals',q16:'Vocabulary',
  q17:'Profit and loss',q18:'Letter coding',q19:'Web protocols',q20:'Spelling',
  q21:'Simple interest',q22:'Ranking',q23:'Data structures',q24:'Passive voice'
};

export const questionKey=q=>JSON.stringify([q.id,q.revision??1]);

function tally(group,state){
  group[state]++;
  group.answered=group.correct+group.incorrect;
  group.accuracy=group.answered?Math.round(100*group.correct/group.answered):null;
}
const counts=()=>({correct:0,incorrect:0,unanswered:0,answered:0,accuracy:null});

export function summarize(attempts,bookmarks){
  const total=counts(),subjects=new Map(),topics=new Map(),latest=new Map();
  const saved=[],trend=[];
  const newer=new Map(),timed=new Map();
  for(const {id,title,startedAt,deadline,mockKey,submittedAt,result} of attempts.filter(a=>a.result).sort((a,b)=>b.submittedAt-a.submittedAt)){
    const rows=result.rows??[];
    for(const {q,state,timeMs} of rows){
      if(!topicOf(q)||!Number.isSafeInteger(timeMs)||timeMs<1000||!(deadline>startedAt))continue;
      const key=topicId(q);
      if(!timed.has(key))timed.set(key,{subject:q.subject,topic:topicOf(q),ms:0,budget:0,over:0,...counts()});
      const group=timed.get(key);
      const allowance=(deadline-startedAt)/rows.length;
      group.ms+=timeMs;
      group.budget+=allowance;
      if(timeMs>allowance)group.over++;
      tally(group,state);
    }
    const answered=rows.filter(r=>r.state!=='unanswered').length;
    const elapsed=Math.min(submittedAt,deadline)-startedAt;
    let pace=null;
    if(answered&&Number.isFinite(startedAt)&&Number.isFinite(deadline)&&elapsed>=1000){
      pace={answered,total:rows.length,seconds:Math.max(1,Math.round(elapsed/1000/answered)),
        budget:Math.round((deadline-startedAt)/1000/rows.length),
        accuracy:Math.round(100*rows.filter(r=>r.state==='correct').length/answered)};
      if(mockKey){
        const recent=newer.get(mockKey);
        if(recent&&Math.min(recent.answered,answered)>=5&&recent.total===pace.total){
          recent.change={seconds:recent.seconds-pace.seconds,accuracy:recent.accuracy-pace.accuracy};
        }
        newer.set(mockKey,pace);
      }
    }
    trend.push({id,title,submittedAt,pace,score:result.score,max:result.max,
      percent:Math.round(100*result.score/result.max)});
    for(const {q,state,chosen} of result.rows??[]){
      tally(total,state);
      if(!subjects.has(q.subject))subjects.set(q.subject,{subject:q.subject,...counts()});
      tally(subjects.get(q.subject),state);
      const topic=q.topic??sampleTopics[q.id];
      if(topic){
        const key=JSON.stringify([q.subject,topic]);
        if(!topics.has(key))topics.set(key,{subject:q.subject,topic,...counts()});
        tally(topics.get(key),state);
      }
      const key=questionKey(q);
      const entry={id,title,q,chosen};
      if(bookmarks.get(key)===id)saved.push(entry);
      if(state!=='unanswered'&&!latest.has(key))latest.set(key,{state,entry});
    }
  }
  const missed=[...latest.values()].filter(x=>x.state==='incorrect').map(x=>x.entry);
  const weak=[...topics.values()].filter(t=>t.incorrect>0)
    .sort((a,b)=>a.correct/a.answered-b.correct/b.answered||b.incorrect-a.incorrect);
  const topicPace=[...timed.values()].map(({ms,budget,...t})=>{
    const visits=t.answered+t.unanswered;
    const advice=visits<3?'Collect more timed examples.':
      t.unanswered>=visits/2?'Try a short untimed set before your next mock.':
      ms>budget&&t.accuracy>=80?'Keep your accuracy. Flag long questions and return on a second pass.':
      ms>budget?'Review the method, then practise with a time limit.':
      t.accuracy<60?'Use some of your spare time to check each answer.':'Keep this pace.';
    return {...t,visits,seconds:Math.round(ms/visits/1000),budgetSeconds:Math.round(budget/visits/1000),advice};
  }).sort((a,b)=>b.over-a.over||b.seconds-a.seconds);
  return {topicPace,total,subjects:[...subjects.values()],weak,trend,missed,saved};
}

const dayMs=86400000;
export const istDay=time=>Math.floor((time+19800000)/dayMs);
export const topicOf=q=>q.topic??sampleTopics[q.id];
const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export const topicId=q=>JSON.stringify([normalize(q.subject),normalize(topicOf(q))]);

export function studyPlan(attempts,tests,now,target=10){
  const today=istDay(now),days=new Map(),topics=new Map();
  const week=[{answered:0,correct:0},{answered:0,correct:0}],bySubject=new Map();
  const sorted=attempts.filter(a=>a.result&&a.submittedAt<=now).sort((a,b)=>b.submittedAt-a.submittedAt);
  for(const a of sorted){
    const day=istDay(a.submittedAt);
    for(const {q,state} of a.result.rows??[]){
      if(state==='unanswered')continue;
      const key=questionKey(q);
      if(!days.has(day))days.set(day,new Set());
      days.get(day).add(key);
      const period=week[Math.floor((today-day)/7)];
      if(period){
        if(!bySubject.has(q.subject))bySubject.set(q.subject,[counts(),counts()]);
        tally(bySubject.get(q.subject)[Math.floor((today-day)/7)],state);
        period.answered++;
        if(state==='correct')period.correct++;
      }
      if(!topicOf(q))continue;
      const id=topicId(q);
      if(!topics.has(id))topics.set(id,{subject:q.subject,topic:topicOf(q),seen:new Set(),correct:0});
      const group=topics.get(id);
      if(group.seen.size>=10||group.seen.has(key))continue;
      group.seen.add(key);
      if(state==='correct')group.correct++;
    }
  }
  let streak=0,best=0,run=0,previous;
  for(let d=days.has(today)?today:today-1;days.has(d);d--)streak++;
  for(const day of days.keys()){
    run=previous===day+1?run+1:1;
    best=Math.max(best,run);
    previous=day;
  }
  const mastery=[...topics.values()].map(({seen,correct,subject,topic})=>{
    const answered=seen.size,accuracy=Math.round(100*correct/answered);
    const level=answered<5?'Limited evidence':accuracy>=80?'Strong':accuracy>=60?'Developing':'Needs practice';
    return {subject,topic,answered,correct,accuracy,level};
  }).sort((a,b)=>a.accuracy-b.accuracy||b.answered-a.answered);
  const catalogue=new Map();
  for(const t of tests){
    const counts=new Map();
    for(const q of t.questions){
      if(!topicOf(q))continue;
      const id=topicId(q);
      counts.set(id,(counts.get(id)||0)+1);
    }
    for(const [id,count] of counts){
      const old=catalogue.get(id);
      if(!old||count/t.questions.length>old.count/old.total)
        catalogue.set(id,{id:t.id,revision:t.revision,title:t.title,minutes:t.minutes,count,total:t.questions.length});
    }
  }
  const recommendations=mastery.filter(m=>m.accuracy<80||m.answered<5).slice(0,3)
    .map(m=>({...m,test:catalogue.get(topicId(m))??null}));
  const daily=Array.from({length:7},(_,i)=>{
    const d=today-6+i;
    return {date:new Date(d*dayMs).toISOString().slice(0,10),count:days.get(d)?.size??0};
  });
  return {target,streak,best,daily,mastery,recommendations,
    subjectWeeks:[...bySubject].map(([subject,[recent,prior]])=>({subject,recent,prior})),
    week:week.map(p=>({...p,accuracy:p.answered?Math.round(p.correct*100/p.answered):null}))};
}
