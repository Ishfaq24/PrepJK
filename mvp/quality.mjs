import {reviewed} from './bank.mjs';
import {identity,topicKey,coverage} from './planner.mjs';
import {questionKey} from './progress.mjs';

const normalize=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();

export function readiness(items,exams,corrected=new Set()){
  const groups=new Map();
  for(const item of items){
    if(item.status==='archived')continue;
    const key=identity(item.question);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  const duplicates=[],usable=[];
  let conflicts=0;
  for(const group of groups.values()){
    const choices=new Map();
    for(const {question:q,status} of group){
      if(status!=='approved')continue;
      const signature=JSON.stringify(q.options.map(normalize).sort());
      if(!choices.has(signature))choices.set(signature,new Set());
      choices.get(signature).add(normalize(q.options[q.correct]));
    }
    const conflict=[...choices.values()].some(keys=>keys.size>1);
    if(conflict)conflicts++;
    if(group.length>1)duplicates.push({
      prompt:group[0].question.prompt,context:group[0].question.context,conflict,
      copies:group.map(({id,status,question:q})=>({id,status,subject:q.subject,topic:q.topic,answer:q.options[q.correct],source:q.source}))
    });
    if(!conflict)usable.push(...group.filter(i=>reviewed(i)&&!corrected.has(questionKey(i))));
  }
  const reports=exams.filter(e=>!e.archived).map(exam=>{
    const topics=coverage(exam,[]).map(({subject,topic})=>({subject,topic,count:0,unrated:0}));
    const index=new Map(topics.map(t=>[topicKey(t),t]));
    const seen=new Set();
    // Credit a repeated prompt to one syllabus topic, in stable question ID order.
    for(const {question:q} of usable){
      const topic=index.get(topicKey(q)),key=identity(q);
      if(!topic||seen.has(key))continue;
      seen.add(key);
      topic.count++;
      if(!q.difficulty||q.difficulty==='unrated')topic.unrated++;
    }
    const covered=topics.filter(t=>t.count).length;
    const score=topics.length?Math.floor(50*covered/topics.length+50*Math.min(1,seen.size/120)):0;
    return {name:exam.name,revision:exam.revision,topics,covered,available:seen.size,score};
  });
  // Advisory only. Number substitutions can be intentional for drill practice.
  const patterns=new Map();
  for(const group of groups.values()){
    const {subject,prompt,context}=group[0].question;
    if(!/\d/.test(prompt))continue;
    const key=JSON.stringify([subject,context,normalize(prompt).replace(/\d+(?:\.\d+)?/g,'#')]);
    if(!patterns.has(key))patterns.set(key,{subject,prompt,count:0});
    patterns.get(key).count++;
  }
  const templates=[...patterns.values()].filter(g=>g.count>=3).sort((a,b)=>b.count-a.count);
  return {duplicates,conflicts,reports,templates};
}
