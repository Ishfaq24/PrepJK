import {revisionFeedback} from './reports-ui.mjs';
import {mountChart} from './chart.mjs';
import {renderContext} from './formats.mjs';
const rate=n=>n===null?'—':n+'%';
export function paceSummary(pace){
  if(!pace)return '';
  const {answered,total,seconds,budget,accuracy,change}=pace;
  const signed=n=>n>0?'+'+n:String(n);
  const delta=change?`<br>Since the previous timed attempt on this version: ${signed(change.seconds)} s per answer, ${signed(change.accuracy)} percentage points in accuracy.`:'';
  return `<p class="muted">${answered}/${total} answered · ${accuracy}% accuracy · ${seconds} s per answer · ${budget} s budget per question${delta}</p>`;
}
function comparison(data,subject){
  const row=data.study.subjectWeeks?.find(w=>w.subject===subject);
  if(!row)return 'No answers in the last 14 days';
  const {recent,prior}=row;
  const label=w=>w.answered?rate(w.accuracy)+' ('+w.correct+'/'+w.answered+')':'No answers';
  const delta=recent.accuracy-prior.accuracy;
  const change=Math.min(recent.answered,prior.answered)<5?'Limited evidence':
    delta===0?'Unchanged':(delta>0?'+':'')+delta+' percentage points';
  return 'Last 7 days: '+label(recent)+' | Previous 7: '+label(prior)+' | '+change;
}
export async function openProgress(view,api,esc,initial,run){
  const data=await api('/progress');
  const {total,subjects,weak,trend,missed,saved}=data;
  const savedKeys=new Set(saved.map(({q})=>JSON.stringify([q.id,q.revision??1])));
  const root=document.createElement('section');
  root.className='bank analytics';
  view.replaceChildren(root);

  function overview(){
    if(!trend.length)return '<p class="notice">Submit a practice test to see your scores and subject accuracy.</p>';
    return `<section class="card">
      <div class="overview">${[[trend.length,'Tests completed'],[rate(total.accuracy),'Answer accuracy'],[total.correct,'Correct'],[total.incorrect,'Incorrect'],[total.unanswered,'Skipped']].map(([v,label])=>
        `<div><strong>${v}</strong><br>${label}</div>`).join('')}</div>
      <p class="muted">Accuracy counts answered questions only. Each completed attempt contributes once.</p>
    </section>
    ${data.focus?.length?`<section class="card spaced"><h2>Recommended practice</h2>
      <p>Based on your latest answers to up to 10 distinct questions per topic. Repeated mistakes carry more weight. One minute per question, +1 correct, -0.25 wrong. Starts or resumes a graded session.</p>
      ${data.focus.map(t=>`<article class="spaced"><strong>${esc(t.topic)}</strong> &middot; ${esc(t.subject)}
        <p>${t.wrong} of ${t.answered} incorrect${t.answered<5?' &middot; Limited evidence':''}</p>
        <button class="btn" data-do="drill" data-id="focus" data-focus="${esc(t.key).replaceAll('"','&quot;')}">Practise this topic (${t.count})</button></article>`).join('')}
    </section>`:''}
    <div class="chart-slot"></div><section class="card spaced"><h2>Subject accuracy</h2>
    <p class="muted">All-time accuracy with seven-day comparisons in India time. Changes require at least five answers in each period.</p>${subjects.map(s=>`
      <div class="performance"><div><b>${esc(s.subject)}</b><p class="muted">${s.correct} of ${s.answered} answered correctly · ${s.unanswered} skipped</p></div>
      <meter min="0" max="100" value="${s.accuracy??0}" aria-label="Accuracy for ${esc(s.subject).replaceAll('"','&quot;')}"></meter>
      <strong>${rate(s.accuracy)}</strong></div><p class="muted subject-week">${comparison(data,s.subject)}</p>`).join('')}</section>
    <section class="card spaced"><h2>Topics to revisit</h2>
      ${weak.length?'<p class="muted">Topics with mistakes, lowest accuracy first. A single answer gives limited evidence.</p>':'<p>No mistakes recorded for tagged topics.</p>'}
      ${weak.map(t=>`<p><strong>${esc(t.topic)}</strong> · ${esc(t.subject)} · ${t.incorrect} wrong out of ${t.answered} answered (${t.accuracy}% correct)</p>`).join('')}
    </section>
    ${data.topicPace?.length?`<section class="card spaced"><h2>Time by topic</h2>
      <p class="muted">Visible time includes revisits and skips. Hidden tabs and submission dialogs are excluded. Accuracy counts answers only. Only recorded times of at least one second are shown.</p>
      ${data.topicPace.map(t=>`<article class="spaced"><h3>${esc(t.topic)} · ${esc(t.subject)}</h3>
        <p>${t.seconds} s average · ${t.budgetSeconds} s average budget · ${t.over} of ${t.visits} over budget</p>
        <p>${t.answered?rate(t.accuracy)+' accuracy':'No answers'} · ${t.unanswered} skipped</p>
        <p class="muted">${esc(t.advice)}</p></article>`).join('')}
    </section>`:''}
    <section class="card spaced"><h2>Score history</h2>
      <p class="muted">Newest first. Scores include penalties. Pace divides elapsed time, including breaks and skipped questions, by answers given. The budget divides the time limit by all questions. Comparisons require five answers on each attempt.</p>
      ${trend.map(t=>`<div class="performance">
        <div><b>${esc(t.title)}</b><p class="muted">${new Date(t.submittedAt).toLocaleString()}</p>${paceSummary(t.pace)}</div>
        <strong>${t.score} / ${t.max} (${t.percent}%)</strong>
        <button class="btn outline" data-do="open" data-id="${t.id}">Review</button></div>`).join('')}
    </section>`;
  }
  function queue(items,isSaved){
    const hint=isSaved?'Bookmark questions from any completed test to practise them here.':
      'Your latest graded answer to each question determines this list. Answer correctly in a later test to clear it. Practice here leaves your scores unchanged.';
    return `<p class="muted">${hint}</p>${items.length?'':'<p class="notice">'+(isSaved?'No bookmarks yet.':'No missed questions to revise.')+'</p>'}
      ${items.map(({q,id,title},i)=>{
        const marked=savedKeys.has(JSON.stringify([q.id,q.revision??1]));
        return `<article class="card spaced" data-index="${i}" ${isSaved?'data-saved':''}>
          <span class="tag">${esc(q.subject)}</span> <small>${esc(title)}</small>
          ${renderContext(q)}${q.corrected?'<p class="muted">Practice uses the approved correction. Your original score is preserved.</p>':''}<h3>${esc(q.prompt)}</h3>
          ${q.options.map((o,j)=>`<button class="option" data-choice="${j}">${'ABCD'[j]}. ${esc(o)}</button>`).join('')}
          <div role="status"></div>
          <button class="btn outline" data-do="bookmark" data-id="${id}" data-question="${q.id}" aria-pressed="${marked}">${marked?'Remove bookmark':'Bookmark'}</button>
        </article>`;
      }).join('')}`;
  }
  function render(tab){
    root.innerHTML=`<h1>My progress</h1>
      <div class="actions">${[['progress','Overview'],['study','Study plan'],['missed','Revise mistakes ('+missed.length+')'],['saved','Bookmarks ('+saved.length+')']].map(([key,label])=>
        `<button class="btn ${key===tab?'':'outline'}" data-tab="${key}" aria-pressed="${key===tab}">${label}</button>`).join('')}</div>
      ${tab==='study'?studyView(data.study,esc):tab==='progress'?overview():queue(tab==='saved'?saved:missed,tab==='saved')}`;
    if((tab==='missed'&&missed.length)||(tab==='saved'&&saved.length)){
      const entries=tab==='saved'?saved:missed;
      const cards=[...root.querySelectorAll('article[data-index]')];
      const label=document.createElement('label');
      label.textContent=tab==='saved'?'Filter bookmarks by subject':'Filter mistakes by subject';
      const select=document.createElement('select');
      select.id=tab==='saved'?'bookmark-subject':'mistake-subject';
      select.add(new Option('All subjects ('+entries.length+')',''));
      for(const subject of new Set(entries.map(item=>item.q.subject)))
        select.add(new Option(subject,subject));
      select.onchange=()=>cards.forEach(card=>{
        card.hidden=!!select.value&&entries[card.dataset.index].q.subject!==select.value;
      });
      label.append(select);
      cards[0].before(label);
    }
    if(tab==='study'){
      const form=root.querySelector('#daily-goal');
      const suggestion=root.querySelector('#suggest-goal');
      if(suggestion)suggestion.onclick=()=>{
        form.elements.target.value=suggestion.dataset.target;
        form.elements.target.focus();
        form.querySelector('[role=status]').textContent='Save target to apply this suggestion.';
      };
      form.onsubmit=e=>{
        e.preventDefault();
        const target=form.elements.target.valueAsNumber;
        run(async()=>{
          const saved=await api('/goal',{target},'PUT');
          data.study.target=saved.target;
          render('study');
          root.querySelector('#daily-goal [role=status]').textContent='Target saved.';
        });
      };
    }
    if(tab==='progress'&&trend.length)mountChart(root.querySelector('.chart-slot'),[
      {name:'Last 10 tests',title:'Score trend',points:trend.slice(0,10).reverse().map(t=>({label:t.title+' · '+new Date(t.submittedAt).toLocaleString(),value:t.percent}))},
      {name:'Subjects',title:'Answer accuracy',points:subjects.filter(s=>s.accuracy!==null).map(s=>({label:s.subject,value:s.accuracy}))}
    ],esc);
  }
  root.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.tab)return render(b.dataset.tab);
    if(b.dataset.choice!==undefined){
      const card=b.closest('article');
      const {q}=(card.hasAttribute('data-saved')?saved:missed)[card.dataset.index];
      for(const option of card.querySelectorAll('[data-choice]'))option.disabled=true;
      const feedback=revisionFeedback(q,Number(b.dataset.choice));
      card.querySelector('[role=status]').innerHTML=`<p><strong>${esc(feedback)}</strong></p><p>${esc(q.explanation)}</p>`;
    }
  };
  root.addEventListener('bookmarkchange',e=>{
    const card=e.target.closest('article');
    const fromSaved=card.hasAttribute('data-saved');
    const entry=(fromSaved?saved:missed)[card.dataset.index];
    const keyOf=item=>JSON.stringify([item.q.id,item.q.revision??1]);
    const key=keyOf(entry);
    if(e.detail.saved){
      savedKeys.add(key);
      saved.push(entry);
    }else{
      savedKeys.delete(key);
      const index=saved.findIndex(item=>keyOf(item)===key);
      if(index!==-1)saved.splice(index,1);
      if(fromSaved){
        const subject=root.querySelector('#bookmark-subject')?.value;
        render('saved');
        const filter=root.querySelector('#bookmark-subject');
        if(filter){
          if(subject&&saved.some(item=>item.q.subject===subject))filter.value=subject;
          filter.onchange();
          filter.focus();
        }else root.querySelector('[data-tab=saved]').focus();
      }
    }
    root.querySelector('[data-tab=saved]').textContent='Bookmarks ('+saved.length+')';
  });
  render(initial);
  window.scrollTo(0,0);
}
export function weeklySchedule(plan){
  const {target,daily,recommendations,reviews}=plan;
  const today=daily.at(-1);
  const upcoming=new Map(reviews.upcoming.map(d=>[d.date,d.count]));
  let backlog=reviews.due,focusIndex=0;
  return Array.from({length:7},(_,i)=>{
    const date=new Date(Date.parse(today.date)+i*86400000).toISOString().slice(0,10);
    backlog+=upcoming.get(date)??0;
    const remaining=Math.max(0,target-(i?0:today.count));
    const revise=Math.min(remaining,backlog);
    backlog-=revise;
    const practice=remaining-revise;
    const focus=practice&&recommendations.length?recommendations[focusIndex++%recommendations.length]:null;
    return {date,revise,practice,focus,backlog};
  });
}

function scheduleView(plan,esc){
  const days=weeklySchedule(plan);
  const met=plan.daily.filter(d=>d.count>=plan.target).length;
  return `<section class="card spaced weekly-plan">
    <h2>Your next seven days</h2>
    <p>You reached your current target on ${met} of the last 7 days.</p>
    <p class="muted">Review due questions first, then practise a focus topic. Extra reviews carry forward. This forecast changes as you answer questions. Dates follow India time.</p>
    ${plan.reviews.due?`<p class="spaced"><strong>${plan.reviews.due} due now</strong> · ${plan.reviews.overdue??0} overdue · ${plan.reviews.missedDue??0} previously missed. Review up to 10 per session.</p>
      <button class="btn" data-do="practice">Open revision sessions</button>`:''}
    ${days.map(({date,revise,practice,focus},i)=>`<div class="plan-day">
      <strong>${i?new Date(date).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}):'Today'}</strong>
      <div>${revise?`<p>Review ${revise} questions</p>`:''}
      ${practice?`<p>Practise ${practice} &middot; ${focus?esc(focus.subject)+' / '+esc(focus.topic):'Mixed practice'}</p>`:''}
      ${!revise&&!practice?'Target reached':''}</div></div>`).join('')}
    ${days.at(-1).backlog?`<p>${days.at(-1).backlog} reviews remain beyond this week at your current target.</p>`:''}
  </section>`;
}

function studyView(plan,esc){
  const {daily,target,streak,best,mastery,recommendations,week}=plan;
  const today=daily.at(-1).count;
  const activeDays=daily.slice(-7).filter(d=>d.count>0);
  const suggested=activeDays.length?Math.min(300,Math.ceil(activeDays.reduce((sum,d)=>sum+d.count,0)/activeDays.length)):0;
  const delta=week.every(w=>w.answered)?week[0].accuracy-week[1].accuracy:null;
  return `<section class="card study">
    <div class="section-head"><h2>Today’s practice</h2><strong>${today} / ${target} questions</strong></div>
    <progress value="${Math.min(today,target)}" max="${target}" aria-label="Daily progress"></progress>
    <p>${today>=target?'Daily target reached.':(target-today)+' more distinct questions to reach your target.'}</p>
    ${suggested?`<p>Based on your average across ${activeDays.length} active ${activeDays.length===1?'day':'days'} in the last week.</p>
    <button type="button" id="suggest-goal" class="btn outline" data-target="${suggested}">Use ${suggested} questions per day</button>`:''}
    <form id="daily-goal"  class="actions"><label>Daily target <input name="target" type="number" min="1" max="300" step="1" required value="${target}"></label>
    <button class="btn outline">Save target</button><span role="status"></span></form>
    <p class="muted">Each question revision counts once per day when a test is submitted or expires. Skips do not count. Days reset at midnight IST.</p>
    <div class="study-week">${daily.map(d=>`<div class="${d.count?'practised':''}"><small>${d.date.slice(8)}/${d.date.slice(5,7)}</small><b>${d.count}</b></div>`).join('')}</div>
    <p><strong>${streak} days</strong> current streak · <strong>${best} days</strong> personal best</p>
    <p class="muted">One answered question keeps your streak going. Yesterday’s streak stays active through today.</p>
    <h3>Seven-day accuracy</h3>
    <p>${rate(week[0].accuracy)} from ${week[0].answered} answers · Previous week ${rate(week[1].accuracy)} from ${week[1].answered} answers</p>
    <p>${delta===null?'Both weeks need answers before we can compare them.':(delta>0?'+':'')+delta+' percentage points'}</p>
  </section>
  ${scheduleView(plan,esc)}
  <section class="card spaced"><h2>What to practise next</h2><button class="btn outline" data-do="practice">Daily practice and revision</button>
    ${recommendations.map(m=>`<div class="study-topic"><h3>${esc(m.topic)} · ${esc(m.subject)}</h3>
      <p>${m.correct} of ${m.answered} correct. ${m.answered<5?'Try more distinct questions to build a clearer picture.':'Review your mistakes, then practise this topic again.'}</p>
      ${m.test?`<p>${esc(m.test.title)} · ${m.test.count} of ${m.test.total} questions cover this topic.</p>
      <button class="btn" data-do="start" data-id="${m.test.id}:${m.test.revision}">Start ${m.test.minutes}-minute test</button>`:'<p>No matching test is currently available.</p>'}</div>`).join('')||
      `<p>${mastery.length?'All measured topics are at or above 80%. Try a mixed mock.':'Complete a test to get personalised recommendations.'}</p><button class="btn outline" data-do="home">Browse tests</button>`}
  </section>
  <section class="card spaced"><h2>Topic mastery</h2>
  <p class="muted">Latest graded responses to up to 10 distinct questions per topic. Fewer than 5 gives limited evidence. Strong starts at 80%, developing at 60%. Historical grades are preserved.</p>
  ${mastery.map(m=>`<div class="performance"><div><b>${esc(m.topic)}</b><p>${esc(m.subject)} · ${m.correct}/${m.answered} correct</p></div>
    <meter min="0" max="100" value="${m.accuracy}" aria-label="Topic accuracy"></meter><div><strong>${m.accuracy}%</strong><p>${m.level}</p></div></div>`).join('')}</section>`;
}
