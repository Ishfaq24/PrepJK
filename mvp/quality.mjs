import {gkReference} from './gk-reference.mjs';
import {checkAnswer} from './answer-check.mjs';
import {reviewed} from './bank.mjs';
import {identity,topicKey,coverage,constable,constablePlan} from './planner.mjs';
import {questionKey} from './progress.mjs';

const normalize=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();

export function readiness(items,exams,corrected=new Set()){
  const groups=new Map(),answers={checked:0,manual:0,ineligible:0,issues:[]};
  for(const item of items){
    if(item.status==='archived')continue;
    if(item.status==='approved'&&!reviewed(item))answers.ineligible++;
    const result=checkAnswer(item.question);
    if(!result)answers.manual++;
    else {
      answers.checked++;
      if(result.issue)answers.issues.push({id:item.id,prompt:item.question.prompt,status:item.status,...result});
    }
    const key=identity(item.question);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  const duplicates=[],usable=[];
  let conflicts=0;
  for(const group of groups.values()){
    const choices=new Map(),allKeys=new Map();
    for(const {question:q,status} of group){

      const signature=JSON.stringify(q.options.map(normalize).sort());
      if(!allKeys.has(signature))allKeys.set(signature,new Set());
      allKeys.get(signature).add(normalize(q.options[q.correct]));
      if(status!=='approved')continue;
      if(!choices.has(signature))choices.set(signature,new Set());
      choices.get(signature).add(normalize(q.options[q.correct]));
    }
    const conflict=[...choices.values()].some(keys=>keys.size>1);
    if(conflict)conflicts++;
    if(group.length>1)duplicates.push({
      prompt:group[0].question.prompt,context:group[0].question.context,conflict,disagreement:[...allKeys.values()].some(keys=>keys.size>1),
      copies:group.map(({id,status,question:q})=>({id,status,subject:q.subject,topic:q.topic,answer:status==='review'?'Hidden during review':q.options[q.correct],source:q.source}))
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
  // Show the capacity of the raw inventory separately from actual eligible slots.
  const inventory=constablePlan(items.filter(i=>i.status!=='archived').map(i=>({
    id:i.id,question:i.question,status:'approved'
  })));
  const eligible=constablePlan(usable);
  const sections=constable.sections.map(([subject,target])=>{
    const filled=plan=>target-(plan.shortages.find(s=>s.subject===subject)?.missing??0);
    return {subject,target,inventory:filled(inventory),eligible:filled(eligible)};
  });
  const gk=new Map(),eligibleIds=new Set(usable.map(item=>item.id));
  for(const group of groups.values()){
    const refs=group.filter(({question:q})=>gkReference(q.prompt)?.section===q.subject);
    if(!refs.length)continue;
    const {section,topic}=gkReference(refs[0].question.prompt);
    const key=JSON.stringify([section,topic]);
    if(!gk.has(key))gk.set(key,{section,topic,count:0,eligible:0});
    const row=gk.get(key);
    row.count++;
    if(refs.some(item=>eligibleIds.has(item.id)))row.eligible++;
  }
  const active=items.filter(i=>i.status!=='archived');
  const progress={active:active.length,eligible:usable.length,
    disagreements:active.filter(i=>i.disagreement).length,
    returned:active.filter(i=>i.status==='draft'&&i.feedback&&!i.disagreement).length};
  return {progress,gkTopics:[...gk.values()],sections,answers,duplicates,conflicts,reports,templates};
}
