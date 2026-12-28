export async function openEvents(view,api,run,esc,resume){
  const data=await api('/competitions');
  const drafts=data.admin?(await api('/mocks')).filter(m=>m.status==='draft'):[];
  const refresh=()=>openEvents(view,api,run,esc,resume);
  const date=n=>new Date(n).toLocaleString();
  const entryButtons=e=>`      ${e.attempt?`<button class="btn" data-do="open" data-id="${e.attempt}">${e.status==='finished'?'Review result':'Open entry'}</button>`:
        e.status==='live'&&data.student?'<button class="btn" data-event-action="join">Enter now</button>':''}
      ${e.status==='finished'?'<button class="btn outline" data-event-action="standings">Leaderboard</button>':''}
`;
  view.innerHTML=`<section class="bank events">
    <div class="section-head"><h1>Competitions</h1><button class="btn outline" data-do="events">Refresh</button></div>
    <p>One entry per student. Everyone finishes at the same time. Results appear after closing. Times use your device’s time zone (${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}).</p>
    ${data.admin?`<article class="card spaced"><h2>Schedule a competition</h2>
    ${drafts.length?`<form><label>Mock draft <select required name="mock"><option value="">Choose a draft</option>
      ${drafts.map(m=>`<option value="${m.id}">${esc(m.title)} · v${m.revision} · ${m.minutes} min</option>`).join('')}</select></label>
      <label>Start time <input type="datetime-local" name="start" required></label>
      <p class="muted">The draft duration sets the closing time. Use fresh questions. Scheduling freezes this version and cannot be undone here.</p>
      <button class="btn">Schedule</button></form>`:'<p>Create a mock draft first.</p>'}
      <button class="textbtn" data-do="mocks">Manage mocks</button></article>`:''}
    <div class="event-list">${data.events.map(e=>`<article class="card spaced" data-event="${e.id}">
      <span class="tag">${e.status}</span><h2>${esc(e.title)}</h2>
      <p>${date(e.start)} – ${date(e.end)}</p>
      <p>${e.count} questions · +${e.marks} correct · −${e.penalty} incorrect · <span data-count>${e.participants}</span> entered</p>
      <div class="actions">
      ${entryButtons(e)}
      </div><div class="board"></div></article>`).join('')||'<p class="notice">No competitions scheduled yet.</p>'}</div>
    </section>`;
  const list=view.querySelector('.event-list');
  // Update counts without disturbing an admin's scheduling form.
  if(data.events.some(e=>e.status!=='finished')){
    const poll=async()=>{
      if(!list.isConnected)return;
      try{
        const response=await fetch('/api/competitions',{cache:'no-store'});
        if(response.status===401)return;
        if(response.ok&&list.isConnected){
          const update=await response.json();
          if(!list.isConnected)return;
          for(const event of update.events){
            const card=list.querySelector('[data-event="'+event.id+'"]');
            const before=data.events.find(e=>e.id===event.id);
            if(!card||!before)continue;
            card.querySelector('[data-count]').textContent=event.participants;
            if(before.status===event.status&&before.attempt===event.attempt)continue;
            before.status=event.status;
            before.attempt=event.attempt;
            card.querySelector('.tag').textContent=event.status;
            card.querySelector('.actions').innerHTML=entryButtons(event);
          }
        }
      }catch{ /* Keep the last confirmed event state until the next poll. */ }
      if(list.isConnected&&data.events.some(e=>e.status!=='finished'))setTimeout(poll,10000);
    };
    setTimeout(poll,10000);
  }
  const form=view.querySelector('form');
  if(form)form.onsubmit=e=>{
    e.preventDefault();
    const m=drafts.find(x=>x.id===form.elements.mock.value);
    const start=new Date(form.elements.start.value).getTime();
    if(!confirm('Schedule '+m.title+' from '+date(start)+' until '+date(start+m.minutes*60000)+'?'))return;
    run(async()=>{
      await api('/competitions',{mock:m.id,revision:m.revision,start});
      await refresh();
    });
  };
  view.querySelector('.events').onclick=e=>{
    const action=e.target.dataset.eventAction;
    if(!action)return;
    const card=e.target.closest('[data-event]');
    const path='/competitions/'+card.dataset.event+'/'+action;
    run(async()=>{
      if(action==='join')return resume((await api(path,{})).attempt);
      const rows=await api(path);
      const mine=rows.find(r=>r.mine);
      const mean=rows.reduce((sum,r)=>sum+r.score,0)/rows.length;
      card.querySelector('.board').innerHTML=rows.length?`
        <p><strong>${mine?'Your rank '+mine.rank+' of '+rows.length+' · '+mine.percentile+' percentile · ':''}Mean score ${mean.toFixed(2)}</strong></p>
        <p class="muted">Equal scores share rank. Percentile is the percentage of entrants scoring at or below this score.</p>
        <div class="admin-scroll"><table><thead><tr><th>Rank</th><th>Entrant</th><th>Score</th><th>Accuracy</th><th>Percentile</th></tr></thead>
        <tbody>${rows.map(r=>`<tr><td>${r.rank}</td><td>${r.mine?'<strong>You</strong>':esc(r.alias)}</td><td>${r.score}</td><td>${r.accuracy}%</td><td>${r.percentile}</td></tr>`).join('')}</tbody></table></div>`:'<p>No entries.</p>';
    });
  };
}
