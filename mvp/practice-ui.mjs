const descriptions={
  daily:'One rotating quiz per day. Return here to resume it or check your score.',
  adaptive:'Start with overdue mistakes, then review due questions and explore weaker topics.',
  revision:'Practise up to ten questions that are due today or overdue.'
};
export async function practiceScreen(view,api){
  const {date,due,sessions,upcoming}=await api('/practice');
  view.innerHTML=`<section class="practice">
    <div class="section-head"><h1>Daily practice</h1><button class="btn outline" data-do="practice">Refresh</button></div>
    <p>${date} · India time · ${due} questions due for revision</p>
    <p>One minute per question. +1 correct, −0.25 incorrect, zero for skips. The timer continues when you leave.</p>
    <div class="catalogue">${sessions.map(s=>`<article class="card testcard">
      <span class="tag">${s.done?'Completed':s.id?'In progress':s.count?'Ready':'Caught up'}</span>
      <h2>${s.title}</h2><p>${descriptions[s.type]}</p>
      ${s.count?`<strong>${s.count} questions · ${s.count} min</strong>
      <button class="btn" data-do="${s.id?'open':'drill'}" data-id="${s.id||s.type}">${s.done?'Review result':s.id?'Resume':'Start session'}</button>`:
      '<p>No eligible questions right now.</p>'}</article>`).join('')}</div>
    <section class="card spaced"><h2>Upcoming revision</h2>
      <p>After a mistake, try again tomorrow. Correct answers move to longer intervals of 1, 3, 7, 14 and 30 days. Skips leave the schedule unchanged.</p>
      ${upcoming.map(day=>`<p class="spaced"><strong>${day.date}</strong> · ${day.count} questions</p>`).join('')||'<p class="spaced">Complete a test to schedule your next review.</p>'}
      <div class="actions"><button class="btn outline" data-do="study">Study plan</button><button class="btn outline" data-do="progress">My progress</button></div>
    </section><p class="spaced">Sessions use sample questions and current approved questions from published mocks.</p>
  </section>`;
  window.scrollTo(0,0);
}
