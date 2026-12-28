export async function courseScreen(view,api,run,esc){
  const {admin,items,choices}=await api('/courses');
  const refresh=()=>courseScreen(view,api,run,esc);
  const control=(action,label)=>`<button type="button" class="btn outline" data-course="${action}">${label}</button>`;
  const open=(id,label)=>`<button class="btn" data-do="open" data-id="${id}">${label}</button>`;
  const key=m=>m.id+':'+m.revision;
  function card(c){
    const ready=c.units.every(u=>u.available);
    const next=c.units.findIndex(u=>!u.review);
    return `<article class="card spaced" data-series="${c.id}">
      <span class="tag">${esc(c.exam.name)} &middot; Syllabus v${c.exam.revision}</span>
      <h2>${esc(c.title)}</h2><p>${c.units.length} tests &middot; ${c.units.reduce((sum,u)=>sum+u.minutes,0)} minutes</p>
      ${c.premium?'<p>Premium lessons</p>':''}
      ${c.locked?'<button class="btn" data-do="billing">View test passes</button>':''}
      ${!ready?'<p class="notice">One or more tests have changed. New enrollments are paused.</p>':''}
      ${c.enrolled?`<p>${c.completed} / ${c.units.length} completed &middot; ${next<0?'Series complete':'Enrolled'}</p>
      <progress max="${c.units.length}" value="${c.completed}" aria-label="Series completion"></progress>`:''}
      ${c.units.map((m,i)=>`<details class="spaced" ${c.enrolled&&next===i?'open':''}>
        <summary>${i+1}. ${esc(m.title)} &middot; ${m.minutes} min ${m.review?' &middot; Completed':''}</summary>
        ${m.lesson?`<p class="lesson">${esc(m.lesson)}</p>`:''}
        ${!m.available?'<p>Unavailable for new attempts</p>':''}
        ${c.enrolled?`<div class="actions">
          ${m.review?open(m.review,'Review score '+m.score):''}
          ${m.resume?open(m.resume,'Resume or view result'):m.available?`<button class="btn" data-do="start" data-id="${key(m)}">${m.review?'Retake':'Start test'}</button>`:''}
        </div>`:''}</details>`).join('')}
      ${admin?`<p class="spaced">Status &middot; ${c.status}</p>
        <details><summary>Enrolled students (${c.roster.length})</summary>
        ${c.roster.map(r=>`<p>${esc(r.email)} <button class="textbtn" data-remove="${r.owner}">Remove</button></p>`).join('')}</details>
        <div class="actions">${c.status==='draft'?control('edit','Edit draft'):control('copy','Copy to draft')}
        ${c.status==='published'?control('close','Close enrollment'):ready?control('publish',c.status==='closed'?'Reopen enrollment':'Publish series'):''}</div>`:
        `<div class="actions">${c.enrolled?control('leave','Leave series'):ready&&!c.locked?control('join','Enroll'):''}</div>`}
    </article>`;
  }
  function editor(c,copy){
    const exams=new Map(choices.map(m=>[key(m.exam),m.exam]));
    view.innerHTML=`<section class="bank access courses"><form class="card">
      <h1>Series draft</h1>
      <label>Title<input name="title" required maxlength="120"></label>
      <label><input type="checkbox" name="premium" ${c?.premium?'checked':''}> Require a test pass for enrollment and lessons. Standalone mocks stay free.</label>
      <label>Exam<select name="exam" required>${[...exams].map(([id,e])=>`<option value="${id}">${esc(e.name)} v${e.revision}</option>`).join('')}</select></label>
      <p>Choose published tests in study order. Add optional lesson notes before each test.</p>
      <div class="units"></div><div class="actions">${control('add','Add test')}
      <button class="btn" type="submit">Save draft</button>${control('cancel','Cancel')}</div></form></section>`;
    const form=view.querySelector('form'),list=form.querySelector('.units'),exam=form.elements.exam;
    form.elements.title.value=c?.title||'';
    if(c&&exams.has(key(c.exam)))exam.value=key(c.exam);
    function add(unit){
      const row=document.createElement('fieldset');
      row.className='spaced';
      row.innerHTML=`<label>Test<select required><option value="">Choose a test</option>
        ${choices.filter(m=>key(m.exam)===exam.value).map(m=>`<option value="${key(m)}">${esc(m.title)} v${m.revision}</option>`).join('')}</select></label>
        <label>Lesson notes<textarea rows="4" maxlength="2000"></textarea></label>
        <div class="actions">${control('up','Move up')}${control('remove','Remove test')}</div>`;
      if(unit){
        row.querySelector('select').value=key(unit);
        row.querySelector('textarea').value=unit.lesson;
      }
      list.append(row);
    }
    if(c)c.units.forEach(add);else add();
    exam.onchange=()=>{
      for(const row of [...list.children]){
        const lesson=row.querySelector('textarea').value;
        row.remove();
        add();
        list.lastChild.querySelector('textarea').value=lesson;
      }
    };
    form.onclick=e=>{
      const action=e.target.dataset.course,row=e.target.closest('fieldset');
      if(action==='add'&&list.childElementCount<30)add();
      if(action==='remove')row.remove();
      if(action==='up'&&row.previousElementSibling)list.insertBefore(row,row.previousElementSibling);
      if(action==='cancel')run(refresh);
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const units=[...list.children].map(r=>({mock:r.querySelector('select').value,lesson:r.querySelector('textarea').value}));
      run(async()=>{
        await api('/courses',{action:'save',id:copy?undefined:c?.id,version:c?.version,title:form.elements.title.value,premium:form.elements.premium.checked,units});
        await refresh();
      });
    };
    window.scrollTo(0,0);
  }
  view.innerHTML=`<section class="bank courses"><div class="section-head"><h1>${admin?'Manage courses':'Test series'}</h1>
    ${admin&&choices.length?control('new','New series'):''}${control('refresh','Refresh')}</div>
    <p>${admin?'Publish mocks linked to an active syllabus first. Closing enrollment retains access for enrolled students.':'Enroll for lesson notes and progress tracking. Earlier attempts on the same test version count. Timers start when you start a test.'}</p>
    ${items.sort((a,b)=>Number(b.enrolled)-Number(a.enrolled)).map(card).join('')||'<p class="spaced">No series available yet.</p>'}</section>`;
  view.querySelector('.courses').onclick=e=>{
    const {course,remove}=e.target.dataset;
    if(!course&&!remove)return;
    if(course==='new')return editor();
    if(course==='refresh')return run(refresh);
    const c=items.find(i=>i.id===e.target.closest('[data-series]').dataset.series);
    if(course==='edit'||course==='copy')return editor(c,course==='copy');
    const action=remove?'remove':course;
    const message={remove:'Remove this enrollment? Attempts stay saved.',leave:'Leave this series? Attempts stay saved. Closed series cannot be rejoined.',publish:'Open enrollment for this series?',close:'Stop new enrollments?'}[action];
    if(message&&!confirm(message))return;
    run(async()=>{
      await api('/courses',{action,id:c.id,version:c.version,owner:remove});
      await refresh();
    });
  };
  window.scrollTo(0,0);
}

export async function billingScreen(view,api,run,esc){
  const {admin,enabled,exams,orders,summary:s,coupons,now}=await api('/billing');
  const money=n=>n==null?'Pending verification':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n/100);
  const date=n=>new Date(Number(n)).toLocaleString();
  const control=(action,id,text)=>`<button type="button" class="btn outline" data-bill="${action}" data-value="${id}">${text}</button>`;
  const active=orders.filter(o=>o.access==='active');
  function dashboard(){
    return `<h2>All-time sandbox activity</h2>
      <div class="rank-grid">${[['Captured',money(s.gross)],['Known refunds',money(s.refunded)],['After refunds',money(s.net)],['Discounts',money(s.discount)],['Active passes',s.active],['Suspended',s.paused],['Expired passes',s.expired],['Pending orders',s.pending]].map(([label,value])=>`<div>${label}<strong>${value}</strong></div>`).join('')}</div>
      <p>${s.plans.exam} exam and ${s.plans.premium} premium payments captured, including refunded payments. Totals exclude gateway fees and taxes.</p>
      ${s.unknown?`<p class="notice">${s.unknown} refunds need reconciliation. Check those transactions before using the net total.</p>`:''}
      <form class="card spaced" id="coupon-form"><h2>New discount code</h2>
        <p>Reusable until disabled or expired. Existing checkout links keep their quoted price.</p>
        <label>Code<input name="code" required minlength="3" maxlength="24" pattern="[a-zA-Z0-9_\\-]{3,24}"></label>
        <label>Applies to<select name="plan"><option value="all">All passes</option><option value="exam">Exam passes</option><option value="premium">Premium</option></select></label>
        <label>Discount (%)<input type="number" name="percent" min="1" max="90" required value="10"></label>
        <label>Days valid<input type="number" name="days" min="1" max="365" required value="7"></label>
        <button class="btn" type="submit">Create code</button></form>
      ${coupons.map(c=>`<article class="card spaced"><b>${esc(c.code)} &middot; ${c.percent_off}% off &middot; ${c.plan}</b>
       <p>${orders.filter(o=>o.code===c.code&&['paid','refunded'].includes(o.status)).length} captures &middot; Expiry ${date(c.expires)}</p>
       ${c.disabled?'Disabled':Number(c.expires)<=now?'Expired':control('disable',c.code,'Disable code')}</article>`).join('')}`;
  }
  function plans(){
    return `<section class="card"><h2>My passes</h2>
      ${active.map(o=>`<p>${esc(o.label)} until ${date(o.expires)}</p>`).join('')||'No active passes.'}
      <p>Passes last 30 days. Choose a new pass after expiry. Standalone tests stay free.</p>
      <button class="btn spaced" data-do="courses">Browse test series</button></section>
      <form class="card spaced" id="price"><h2>Choose a pass</h2>
      <label>Premium lessons<select name="scope"><option value="premium">All exams &middot; ${money(19900)}</option>
      ${exams.map(e=>`<option value="${e.id}">${esc(e.name)} &middot; ${money(9900)}</option>`).join('')}</select></label>
      <label>Discount code (optional)<input name="code" maxlength="24"></label>
      <button class="btn" type="submit">Check price</button>
      <div class="quote" role="status"></div></form>`;
  }
  view.innerHTML=`<section class="bank access billing">
    <div class="section-head"><h1>${admin?'Commercial dashboard':'Plans and receipts'}</h1><button class="btn outline" data-do="billing">Refresh</button></div>
    <p class="notice">Sandbox only. No real charges or automatic renewals. ${enabled?'Use test payment details only.':'Checkout is disabled until test credentials are configured.'}</p>
    ${admin?dashboard():plans()}
    <h2 class="spaced">Sandbox transactions</h2>
    <label>Filter transactions<input type="search" placeholder="Plan, reference, code or status"></label>
    ${orders.map(o=>`<article class="card spaced" data-order>
      <span class="tag">${esc(o.access||o.status)}</span>
      <h3>${esc(o.label)} &middot; ${money(o.amount)}</h3>
      ${admin?`<p>${esc(o.email)}</p>`:''}
      <p>${date(o.created)} &middot; Reference ${esc(o.id)}</p>
      ${o.code?`<p>${esc(o.code)} saved ${money(o.saving)}</p>`:''}
      ${o.payment?`<p>Test payment ${esc(o.payment)}</p>`:''}
      ${o.paid?`<p>Paid ${date(o.paid)}</p>`:''}
      ${o.status==='refunded'?`<p>Refund &middot; ${money(o.refund)}</p>`:''}
      ${o.status==='paid'?`<p>Expiry ${date(o.expires)}</p>`:''}
      <div class="actions">
      ${admin&&o.access==='active'?control('pause',o.id,'Suspend access'):''}
      ${admin&&o.access==='paused'?control('restore',o.id,'Restore access'):''}
      ${enabled&&o.url?`<a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Open test checkout</a>`:''}
      ${enabled&&['pending','paid','refunded'].includes(o.status)?control('sync',o.id,'Check payment'):''}
      ${enabled&&o.status==='pending'?control('cancel',o.id,'Cancel checkout'):''}</div></article>`).join('')||'<p>No transactions yet.</p>'}
  </section>`;
  const root=view.querySelector('.billing'),form=root.querySelector('form');
  const refresh=()=>billingScreen(view,api,run,esc);
  const search=root.querySelector('[type=search]');
  search.oninput=()=>root.querySelectorAll('[data-order]').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(search.value.trim().toLowerCase()));
  let purchase;
  if(!admin)form.oninput=()=>{purchase=null;form.querySelector('.quote').replaceChildren();};
  form.onsubmit=e=>{
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(form));
    run(async()=>{
      if(admin){
        await api('/billing',{...fields,action:'coupon',percent:Number(fields.percent),days:Number(fields.days)});
        return refresh();
      }
      const q=await api('/billing',{action:'quote',scope:fields.scope==='premium'?'premium':'exam',code:fields.code});
      purchase={action:'create',scope:fields.scope,code:q.coupon,expected:q.amount};
      form.querySelector('.quote').innerHTML=`<p>Discount ${money(q.base-q.amount)} &middot; <strong>Total ${money(q.amount)}</strong></p>${enabled?control('create','','Create test checkout'):''}`;
    });
  };
  root.onclick=e=>{
    const {bill:action,value:id}=e.target.dataset;
    if(!action)return;
    const prompts={disable:'Disable this code for future purchases?',pause:'Suspend access? The expiry date stays the same.',restore:'Restore this pass until its original expiry?',cancel:'Cancel this checkout?',create:'Create a test payment link at the quoted price?'};
    if(prompts[action]&&!confirm(prompts[action]))return;
    run(async()=>{await api('/billing',action==='create'?purchase:{action,id});await refresh();});
  };
}
