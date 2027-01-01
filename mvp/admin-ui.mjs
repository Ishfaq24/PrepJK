import {mountChart} from './chart.mjs';
const sum=group=>Object.values(group).reduce((a,b)=>a+b,0);
const percent=n=>n===null?'—':n+'%';
const tabs={overview:'Overview',beta:'Private beta',users:'Users',content:'Content quality',performance:'Mock performance'};
const roles=['student','author','reviewer'];
const link=(action,name)=>`<button class="btn outline" data-do="${action}">${name}</button>`;
function tiles(entries){
  return `<div class="admin-tiles">${entries.map(([label,n])=>`<div><small>${label}</small><strong>${n}</strong></div>`).join('')}</div>`;
}
function table(headers,rows,empty){
  if(!rows.length)return `<p class="muted">${empty}</p>`;
  return `<div class="admin-scroll"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function group(title,values){
  const total=sum(values);
  return `<article class="card"><h2>${title}</h2>${Object.entries(values).map(([label,n])=>
    `<div class="admin-bar"><span>${label==='review'?'In review':label}</span><meter aria-label="${label}" min="0" max="${total||1}" value="${n}"></meter><b>${n}</b></div>`).join('')}</article>`;
}

function qualityReport({progress,gkTopics=[],sections,answers,duplicates,conflicts,reports,templates=[]},esc){
  return `<article class="card spaced readiness"><h2>Exam readiness</h2>
    <p>Up to 50 points for the share of syllabus topics covered and 50 for distinct approved questions toward a 120-question paper. The score is a planning estimate. Check the actual exam blueprint before publishing.</p>
    <p class="muted">Each prompt and context counts once per exam. Conflicting approved keys and corrected revisions are excluded.</p>
    ${reports.map(r=>`<details class="spaced"><summary>${esc(r.name)} v${r.revision} &middot; ${r.score}/100</summary>
      <progress value="${r.score}" max="100" aria-label="Exam readiness"></progress>
      <p>${r.covered} of ${r.topics.length} topics covered &middot; ${r.available} distinct questions &middot; ${Math.max(0,120-r.available)} more needed for 120</p>
      ${table(['Subject','Topic','Available','Unrated'],r.topics.sort((a,b)=>a.count-b.count).map(t=>[esc(t.subject),esc(t.topic),t.count||'<strong>Missing</strong>',t.unrated]),'No topics.')}
    </details>`).join('')||'<p>Add an active exam syllabus to assess coverage.</p>'}
    </article>
    ${progress?`<article class="card spaced"><h2>Independent review</h2>
      <p>${progress.eligible} of ${progress.active} active questions eligible for use</p>
      <progress aria-label="Eligible questions" value="${progress.eligible}" max="${progress.active||1}"></progress>
      <p>Open answer disagreements: ${progress.disagreements} · Other change requests: ${progress.returned}</p>
      ${link('bank','Open review queue')}</article>`:''}
    ${sections?`<article class="card spaced"><h2>Constable (Armed/IRP/SDRF) · 100 questions</h2>
      <p>Slots by subject for items 323 and 324. Inventory includes unreviewed questions. Each column is capped at the section target. Verify individual topics before publishing.</p>
      ${table(['Section','Target','Inventory slots','Eligible slots','Still needed'],sections.map(s=>[esc(s.subject),s.target,s.inventory,s.eligible,s.target-s.eligible]),'')}
    </article>`:''}
    ${gkTopics.length?`<article class="card spaced"><h2>Mapped GK questions</h2>
      <p>Only topics represented by the source-checked draft set appear here. Counts include distinct prompts across active revisions.</p>
      ${table(['Section','Syllabus topic','Inventory','Eligible'],gkTopics.map(t=>[esc(t.section),esc(t.topic),t.count,t.eligible]),'')}
    </article>`:''}
    ${answers?`<article class="card spaced"><h2>Answer checks</h2>
      <p>Across active revisions, ${answers.checked} checked against rules or reference answers, ${answers.issues.length} flagged and ${answers.manual} outside automated coverage. All require independent editorial review.</p>
      <p>Approved questions failing eligibility checks &middot; ${answers.ineligible}. Check reviewer identity, usage rights and flagged answers before publishing.</p>
      ${table(['Reference','Status','Problem','Expected','Question'],answers.issues.map(i=>[esc(i.id.slice(0,8)),esc(i.status),esc(i.issue),esc(String(i.expected)),esc(i.prompt)]),'No calculation discrepancies detected.')}
      </article>`:''}
    ${templates.length?`<article class="card spaced"><h2>Repeated number patterns (${templates.length})</h2>
      <p>Three or more prompts differ only in their numbers. Review these before publishing a full mock.</p>
      ${table(['Subject','Variants','Example'],templates.map(g=>[esc(g.subject),g.count,esc(g.prompt)]),'')}
    </article>`:''}
    <article class="card spaced duplicates"><h2>Repeated questions (${duplicates.length})</h2>
    <p>${conflicts} groups have conflicting approved answers for the same options. Review copies before archiving any question.</p>
    ${duplicates.sort((a,b)=>Number(b.conflict)-Number(a.conflict)).map(g=>`<details class="spaced"><summary>${g.conflict?'Conflicting keys':g.disagreement?'Check draft keys':'Repeated prompt'} &middot; ${esc(g.prompt)}</summary>
      ${g.context?`<p>${esc(g.context)}</p>`:''}
      ${table(['Reference','Status','Subject / topic','Key','Source'],g.copies.map(c=>[esc(c.id.slice(0,8)),esc(c.status),esc(c.subject)+' / '+esc(c.topic),esc(c.answer),esc(c.source)]),'')}
    </details>`).join('')||'<p>No repeated prompts with matching context.</p>'}
    ${link('bank','Review question bank')}</article>`;
}

export async function openAdmin(view,api,run,esc,tab='overview',query='',role=''){
  const s=await api(tab==='beta'?'/beta':tab==='users'?'/admin/users':'/admin/stats');
  const show=(target=tab)=>openAdmin(view,api,run,esc,target);
  const tools=`<div class="admin-tools">${link('billing','Commercial dashboard')}${link('courses','Manage courses')}${link('notifications','Announcements')}${link('invitations','Invitations')}${link('support','Support tickets')}${link('bank','Question bank')}${link('queue','Review reports')}${link('events','Competitions')}${link('exams','Exams')}${link('mocks','Manage mocks')}</div>`;
  view.innerHTML=`<section class="admin">
    <div class="section-head"><h1>Admin dashboard</h1><button class="btn outline" data-panel="${tab}">Refresh</button></div>
    <div class="admin-tabs" role="group" aria-label="Admin sections">${Object.entries(tabs).map(([key,label])=>
    `<button data-panel="${key}" aria-pressed="${tab===key}">${label}</button>`).join('')}</div>
    <div class="admin-body"></div>${tools}</section>`;
  const root=view.querySelector('.admin'),body=root.querySelector('.admin-body');
  root.onclick=e=>{
    const target=e.target.closest('[data-panel]')?.dataset.panel;
    if(target)run(()=>show(target));
  };
  if(tab==='beta'){
    const metric=(n,d)=>d?n+' / '+d+' ('+Math.round(100*n/d)+'%)':'No eligible data';
    body.innerHTML=tiles([['Participants',s.members],['Started a test',metric(s.activated,s.members)],
      ['Finalized tests',metric(s.completed,s.started)],['Submitted by student',s.outcomes.manual],
      ['Time expired',s.outcomes.expired],['Reason unknown',s.outcomes.unknown],['Day 7 return',metric(s.returned,s.eligible)]])+
      `<p class="spaced">Only participating students count. Tests include practice and timed submissions, including finalized timeouts. Older tests without a recorded finish reason appear as unknown. Day 7 counts a new start on the seventh calendar day after joining (India time), once that day ends.</p>
       <div class="admin-grid">${group('Would consider a paid pass',s.interests)}${group('Latest reported issue',s.issues)}</div>
       <p>Feedback shows one current response per participant. Unanswered means no feedback submitted. Crash reports are self-reported.</p>`;
    return;
  }
  if(tab==='overview'){
    body.innerHTML=tiles([['Accounts',sum(s.roles)],['Active attempts',s.attempts.active],['Completed attempts',s.attempts.completed],['Published mocks',s.mocks.published]])+
      `<div class="admin-grid">${group('Account roles',s.roles)}${group('Question bank',s.questions)}${group('Custom mocks',s.mocks)}
      <article class="card"><h2>Needs attention</h2>
      <div class="admin-tools">${link('bank',s.questions.review+' questions in review')}${link('mocks',s.mocks.draft+' draft mocks')}</div><p>${s.quality.open} new reports · ${s.quality.pending} awaiting approval</p>
      <p>${s.quality.outdated} published mocks with outdated keys</p>
      <button class="textbtn" data-panel="content">View content quality →</button></article></div>
      <p class="muted">Attempt counts include sample tests. Completed attempts include expired tests.</p>`;
  }else if(tab==='content'){
    body.innerHTML=tiles([['Open reports',s.quality.open],['Second review',s.quality.pending],['Approved corrections',s.quality.corrections],['Outdated mocks',s.quality.outdated]])+
      `<div class="admin-grid">${group('Latest question revisions',s.questions)}${group('Approved by difficulty',s.difficulty)}</div>
      <article class="card"><h2>Subject coverage</h2><p class="muted">Archived questions are excluded.</p>
      ${table(['Subject','Approved','Awaiting approval','Total'],s.subjects.map(x=>[esc(x.name),x.approved,x.total-x.approved,x.total]),'No questions in the bank yet.')}</article>`;
    body.insertAdjacentHTML('afterbegin',qualityReport(s.audit,esc));
  }else if(tab==='performance'){
    body.innerHTML=`<div class="chart-slot"></div><article class="card"><h2>Performance by test version</h2>
      <p class="muted">Mean score includes penalties. Accuracy counts answered questions only. A dash means there is no data yet.</p>
      ${table(['Test','Version','Started','Active','Completed','Mean score','Accuracy'],
        s.performance.map(m=>[esc(m.title),m.revision,m.started,m.started-m.completed,m.completed,percent(m.average),percent(m.accuracy)]),'No published mocks or attempts yet.')}</article>`;
    mountChart(body.querySelector('.chart-slot'),['average','accuracy'].map(metric=>({
      title:'Most attempted tests',name:metric==='average'?'Mean score':'Accuracy',
      points:s.performance.filter(m=>m[metric]!==null).slice(0,12).map(m=>({label:m.title+' · v'+m.revision,value:m[metric]}))
    })),esc);
  }else{
    body.innerHTML=`<article class="card"><h2>Manage users</h2>
      <p class="muted">Changing a role signs the account out on all devices. Administrator roles are managed from the server console.</p>
      <div class="admin-tools"><label>Find a user <input type="search" placeholder="Name or email"></label>
      <label>Role <select><option value="">All roles</option>${[...roles,'admin'].map(r=>`<option>${r}</option>`).join('')}</select></label></div>
      <div class="user-list"></div></article>
      <article class="card"><h2>Recent dashboard role changes</h2>
      ${table(['When','Account','Change','Changed by'],s.changes.map(c=>[new Date(Number(c.changed)).toLocaleString(),esc(c.target),esc(c.previous_role)+' → '+esc(c.new_role),esc(c.actor)]),'No dashboard changes yet.')}</article>`;
    const input=body.querySelector('input'),filter=body.querySelector('select'),list=body.querySelector('.user-list');
    input.value=query;
    filter.value=role;
    function render(){
      const accounts=s.accounts.filter(a=>(!filter.value||filter.value===a.role)&&
        [a.name,a.email].some(value=>value?.toLowerCase().includes(input.value.trim().toLowerCase())));
      list.innerHTML=table(['User','Attempts','Current role','Change role'],accounts.map(a=>[
        `<strong>${esc(a.name||a.email)}</strong>${a.name?'<br>'+esc(a.email):''}`,Number(a.attempts),esc(a.role),
        roles.includes(a.role)?`<form data-user="${a.id}"><select aria-label="New role">${roles.map(r=>`<option ${r===a.role?'selected':''}>${r}</option>`).join('')}</select>
          <button class="btn outline" type="submit">Apply</button></form>`:'Server console'
      ]),'No matching users.');
    }
    input.oninput=filter.onchange=render;
    list.onsubmit=e=>{
      e.preventDefault();
      const account=s.accounts.find(a=>a.id===e.target.dataset.user);
      const next=e.target.querySelector('select').value;
      if(next===account.role||!confirm('Change '+account.email+' from '+account.role+' to '+next+' and sign them out?'))return;
      run(async()=>{
        await api('/admin/users',{id:account.id,previous:account.role,role:next},'PUT');
        await openAdmin(view,api,run,esc,'users',input.value,filter.value);
      });
    };
    render();
  }
  window.scrollTo(0,0);
}
