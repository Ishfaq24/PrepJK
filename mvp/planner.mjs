export const levels=['easy','medium','hard','unrated'];
const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export const topicKey=q=>JSON.stringify([normalize(q.subject),normalize(q.topic)]);
const bucket=q=>JSON.stringify([topicKey(q),q.difficulty||'unrated']);
export const identity=q=>JSON.stringify([normalize(q.prompt),normalize(q.context||'')]);

export function distribution(questions){
  const grouped=new Map();
  for(const q of questions){
    const id=bucket(q);
    if(!grouped.has(id))grouped.set(id,{subject:q.subject,topic:q.topic,difficulty:q.difficulty||'unrated',count:0});
    grouped.get(id).count++;
  }
  return [...grouped.values()];
}

export function coverage(exam,questions){
  const topics=new Map();
  const add=(subject,topic)=>{
    const id=topicKey({subject,topic});
    if(!topics.has(id))topics.set(id,{subject,topic,counts:{easy:0,medium:0,hard:0,unrated:0}});
  };
  if(exam)for(const s of exam.subjects)for(const t of s.topics)add(s.name,t);
  for(const q of questions){
    if(!exam)add(q.subject,q.topic);
    const entry=topics.get(topicKey(q));
    if(entry)entry.counts[q.difficulty||'unrated']++;
  }
  return [...topics.values()];
}

export function matchesPlan(plan,questions){
  if(!Array.isArray(plan)||plan.length>300)return false;
  const actual=new Map(distribution(questions).map(q=>[bucket(q),q.count]));
  for(const row of plan){
    if(typeof row?.subject!=='string'||typeof row.topic!=='string'||!levels.includes(row.difficulty)||
       !Number.isInteger(row.count)||row.count<1||actual.get(bucket(row))!==row.count)return false;
    actual.delete(bucket(row));
  }
  return !actual.size&&new Set(questions.map(identity)).size===questions.length;
}

export function allocate(items,exam,plan,random=null){
  const permitted=exam?new Set(coverage(exam,[]).map(topicKey)):null;
  const pools=new Map();
  for(const item of items){
    if(item.status!=='approved'||item.eligible===false||(permitted&&!permitted.has(topicKey(item.question))))continue;
    const id=bucket(item.question);
    if(!pools.has(id))pools.set(id,[]);
    pools.get(id).push({id:item.id,key:identity(item.question)});
  }
  if(random)for(const pool of pools.values()){
    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
  }
  if(!plan.length||plan.some(p=>!levels.includes(p.difficulty)||!Number.isInteger(p.count)||p.count<1)||
      plan.reduce((n,p)=>n+p.count,0)>300||new Set(plan.map(bucket)).size!==plan.length){
    throw Error('Request 1 to 300 questions using whole counts.');
  }
  // Reassign a previous choice when two categories contain the same prompt.
  const owners=new Map(),selected=[],shortages=[];
  function place(slot,visited){
    const free=slot.pool.find(c=>!owners.has(c.key)&&!visited.has(c.key));
    if(free){
      owners.set(free.key,slot);
      slot.id=free.id;
      return true;
    }
    for(const candidate of slot.pool){
      if(visited.has(candidate.key))continue;
      visited.add(candidate.key);
      const owner=owners.get(candidate.key);
      if(!owner||place(owner,visited)){
        owners.set(candidate.key,slot);
        slot.id=candidate.id;
        return true;
      }
    }
    return false;
  }
  for(const row of plan){
    const pool=pools.get(bucket(row))??[];
    let found=0;
    for(let i=0;i<row.count;i++){
      const slot={pool};
      if(!place(slot,new Set()))break;
      selected.push(slot);
      found++;
    }
    if(found<row.count)shortages.push({...row,available:found,missing:row.count-found});
  }
  return {shortages,ids:selected.map(s=>s.id)};
}

export function generate(items,exam,plan,random=Math.random){
  const {shortages,ids}=allocate(items,exam,plan,random);
  if(shortages.length)throw Error(shortages.map(row=>
    row.subject+' / '+row.topic+' ('+row.difficulty+'): '+row.available+' available, '+row.count+' requested'
  ).join(' | '));
  return ids;
}

// JKSSB notification 14/2025, items 323 and 324. Section quotas only.
export const constable={
  id:'constable-323-324-20261021',
  source:'https://jkssb.nic.in/Pdf/Syllabus_constable_ARMED_IRP_SDRF_21102026.pdf',
  name:'JKSSB Constable (Armed/IRP/SDRF)',
  sections:[
    ['General English',25,'English'],
    ['General Knowledge and current affairs (India)',25,'India GK'],
    ['General Knowledge with special reference to J&K',10,'J&K GK'],
    ['Numerical and Reasoning Ability',25,'Quantitative aptitude','Reasoning'],
    ['Basic Concepts of Computers',15,'Computer knowledge']
  ]
};
function sectionOf(q){
  return constable.sections.find(([subject,,...aliases])=>
    [subject,...aliases].some(name=>normalize(name)===normalize(q.subject)));
}
export function constablePlan(items,random=null){
  const grouped=[];
  for(const item of items){
    const section=sectionOf(item.question);
    if(section)grouped.push({...item,question:{...item.question,subject:section[0],topic:'All topics',difficulty:'unrated'}});
  }
  const quotas=constable.sections.map(([subject,count])=>({subject,count,topic:'All topics',difficulty:'unrated'}));
  return allocate(grouped,null,quotas,random);
}
export function matchesConstable(questions){
  return questions.length===100 && new Set(questions.map(identity)).size===100 &&
    constable.sections.every(section=>questions.filter(q=>sectionOf(q)===section).length===section[1]);
}
