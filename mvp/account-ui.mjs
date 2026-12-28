const password=(name,label,autocomplete='new-password')=>
  `<label>${label}<input type="password" name="${name}" required minlength="12" maxlength="256" autocomplete="${autocomplete}"></label>`;
const current=password('current','Current password','current-password');
const replacement=password('password','New password · 12 to 256 characters')+password('confirm','Confirm new password');
const save=label=>`<button class="btn" type="submit">${label}</button>`;
function submit(form,run,handler){
  form.onsubmit=e=>{
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(form));
    run(async()=>{
      if(fields.confirm!==undefined&&fields.password!==fields.confirm)throw Error('The new passwords do not match.');
      delete fields.confirm;
      await handler(fields);
    });
  };
}

export async function accountScreen(action,view,api,run,login,esc){
  const done=email=>{
    login('login',email);
    const p=document.createElement('p');
    p.className='notice';
    p.textContent='Password updated. All sessions are signed out. Sign in and generate a new recovery code.';
    view.prepend(p);
  };
  if(action==='reset'){
    const email=view.querySelector('[name=email]').value;
    view.innerHTML=`<section class="bank account instructions"><form class="card">
      <h1>Reset password</h1>
      <p>Use the one-time code you saved from your profile. If you have no code, contact the local administrator.</p>
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <label>Recovery code<input type="password" name="code" required autocomplete="off"></label>
      ${replacement}${save('Reset password')}
      <button type="button" class="textbtn" data-do="auth" data-id="login">Back to sign in</button>
      </form></section>`;
    view.querySelector('[name=email]').value=email;
    submit(view.querySelector('form'),run,async fields=>{
      await api('/reset',fields);
      done(fields.email);
    });
    return;
  }
  const p=await api('/profile');
  view.innerHTML=`<section class="bank account">
    <h1>My profile</h1><p>${esc(p.email)} · ${esc(p.role)}</p>
    <form class="card spaced" id="details"><h2>Practice goals</h2>
      <label>Display name<input name="name" maxlength="80" autocomplete="nickname"></label>
      <label>Target exam<input name="target" maxlength="120"></label>
      ${save('Save profile')} <span role="status"></span></form>
    <form class="card spaced" id="recovery"><h2>Account recovery</h2>
      <p>Keep the code somewhere private. It works once and is replaced when you generate another or change your password.</p>
      ${current}${save(p.hasCode?'Replace recovery code':'Generate recovery code')}
      <div role="status"></div></form>
    <form class="card spaced" id="password"><h2>Change password</h2>
      <p>This signs you out on all devices and invalidates your recovery code.</p>
      ${current}${replacement}${save('Change password')}</form>
    <section class="card spaced"><h2>Signed-in devices</h2>
      <p>End all sessions, including this one. Timed tests will keep running.</p>
      <button class="btn outline" type="button" data-do="logout-all">Sign out everywhere</button>
    </section></section>`;
  const details=view.querySelector('#details'),recovery=view.querySelector('#recovery');
  details.elements.name.value=p.name;
  details.elements.target.value=p.target;
  submit(details,run,async fields=>{
    await api('/profile',fields,'PUT');
    details.querySelector('[role=status]').textContent='Profile saved.';
  });
  submit(recovery,run,async fields=>{
    const {code}=await api('/recovery',fields);
    recovery.reset();
    recovery.querySelector('[type=submit]').textContent='Replace recovery code';
    const area=recovery.querySelector('[role=status]');
    area.innerHTML='<p>Save this code now. It will disappear when you leave.</p><code></code> <button type="button" class="textbtn">Hide code</button>';
    area.querySelector('code').textContent=code;
    area.querySelector('button').onclick=()=>area.replaceChildren();
  });
  submit(view.querySelector('#password'),run,async fields=>{
    await api('/password',fields);
    done(p.email);
  });
}

export async function betaScreen(view,api,run){
  function render(data,message=''){
    view.innerHTML=`<section class="bank card beta">
      <h1>Beta feedback</h1>
      <p>Participation is optional. You can use all your tests without joining.</p>
      <p class="spaced">If you join, PrepJK uses test starts and completions from that point to measure participation and seven-day return. Your feedback is linked to your account. The admin beta dashboard shows group counts.</p>
      <p class="spaced">Leaving removes your enrollment and feedback from the live database and beta counts. Test history stays. Existing backups may retain earlier data.</p>
      ${data.joined===null?`<button class="btn spaced" id="join-beta">I agree and want to join</button>`:`
      <form>
        <label>Would you consider a paid exam pass?
          <select name="interest"><option value="unsure">Unsure</option><option value="yes">Yes</option><option value="no">No</option></select>
        </label>
        <label>Main issue encountered
          <select name="issue"><option value="none">None</option><option value="content">Question quality</option><option value="accessibility">Accessibility</option><option value="connectivity">Connection</option><option value="crash">App crash</option><option value="other">Other</option></select>
        </label>
        <div class="actions"><button class="btn" type="submit">Save feedback</button>
        <button type="button" id="leave-beta" class="btn outline">Leave beta</button></div>
      </form>`}
      <p role="status">${message}</p></section>`;
    const form=view.querySelector('form');
    if(!form){
      view.querySelector('#join-beta').onclick=()=>run(async()=>render(await api('/beta',{consent:true}),'Joined.'));
      return;
    }
    form.elements.issue.value=data.issue==='unanswered'?'none':data.issue;
    form.elements.interest.value=data.interest==='unanswered'?'unsure':data.interest;
    form.onsubmit=e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(form));
      run(async()=>render(await api('/beta',values,'PUT'),'Feedback saved.'));
    };
    view.querySelector('#leave-beta').onclick=()=>{
      if(confirm('Leave and delete your beta feedback?'))
        run(async()=>render(await api('/beta',{},'DELETE'),'You have left the beta.'));
    };
  }
  render(await api('/beta'));
}

export async function accessScreen(action,view,api,run,esc,issued=null){
  const path='/'+action;
  const data=await api(path);
  const refresh=code=>accessScreen(action,view,api,run,esc,code);
  const date=n=>new Date(Number(n)).toLocaleString();
  const control=(name,label)=>`<button type="button" class="btn outline" data-access="${name}">${label}</button>`;
  const header=title=>`<div class="section-head"><h1>${title}</h1>${control('refresh','Refresh')}</div>`;
  const message='<label>Message<textarea required name="message" rows="3" maxlength="1500"></textarea></label>';
  const send=label=>`<button class="btn" type="submit">${label}</button>`;
  let html;
  if(action==='invitations'){
    const {inviteOnly}=await api('/registration');
    html=header('Invitations')+`<p>Registration is ${inviteOnly?'invitation only':'open'}. Codes work once for seven days. Share privately. Joining feedback analytics is optional.</p>
      ${control('issue','Generate code')}
      ${issued?`<article class="card spaced"><p>Copy this code now. It will only appear once.</p><code>${esc(issued.code)}</code><p>Invitation ${issued.id.slice(0,8)}</p></article>`:''}
      ${data.map(i=>`<article class="card spaced"><strong>${i.id.slice(0,8)} &middot; ${i.status}</strong>
        <p>Expiry ${date(i.expires)}</p>${i.status==='open'?`<button class="btn outline" data-revoke="${i.id}">Revoke</button>`:''}</article>`).join('')}`;
  }else{
    html=header('Support tickets')+`<p>Messages are visible to the student and admins. Leave out passwords, recovery codes and payment details.</p>
      ${data.admin?'':`<form class="card spaced"><label>Subject<input name="title" maxlength="100" required></label>${message}${send('Open ticket')}</form>`}
      ${data.tickets.map(t=>`<article class="card spaced" data-ticket="${t.id}">
        <span class="tag">${t.status}</span><h2>${esc(t.title)}</h2>
        ${t.messages.map(m=>`<p class="spaced"><strong>${m.from==='admin'?'Support':'Student'} &middot; ${date(m.at)}</strong><br>${m.action==='resolve'?'Marked resolved. ':''}${esc(m.message)}</p>`).join('')}
        <form>${message}<div class="actions">${send(t.status==='resolved'?'Reopen and reply':'Reply')}${t.status==='resolved'?'':control('resolve','Mark resolved')}</div></form>
      </article>`).join('')||'<p class="spaced">No tickets yet.</p>'}`;
  }
  view.innerHTML=`<section class="bank access">${html}</section>`;
  const root=view.querySelector('.access');
  const ticketFor=el=>data.tickets.find(t=>t.id===el.closest('[data-ticket]')?.dataset.ticket);
  async function update(t,action,message){
    await api(path,{id:t.id,version:t.version,action,message},'PUT');
    await refresh();
  }
  root.onsubmit=e=>{
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.target));
    const t=ticketFor(e.target);
    run(async()=>{
      if(t)return update(t,'reply',fields.message);
      await api(path,fields);
      await refresh();
    });
  };
  root.onclick=e=>{
    const {access,revoke}=e.target.dataset;
    if(access==='refresh')run(()=>refresh());
    if(access==='issue')run(async()=>refresh(await api(path,{})));
    if(access==='resolve'&&confirm('Mark this ticket resolved?'))run(()=>update(ticketFor(e.target),'resolve'));
    if(revoke&&confirm('Revoke this invitation?'))run(async()=>{await api(path,{id:revoke},'DELETE');await refresh();});
  };
}

export async function noticeScreen(view,api,run,esc){
  const path='/notifications';
  const {admin,items}=await api(path);
  const refresh=()=>noticeScreen(view,api,run,esc);
  const date=n=>new Date(Number(n)).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
  const unseen=items.filter(i=>!i.read);
  const card=i=>{
    const [label,text,action,link]={
      announcement:['Announcement',i.detail],
      revision:['Revision',i.detail+' question'+(i.detail==='1'?' is':'s are')+' due. Review up to 10 at a time.','practice','Go to revision'],
      daily:['Practice','Start today’s quiz and review your answers.','practice','Daily practice'],
      support:['Support update','Support updated your ticket.','support','View tickets'],
      soon:['Upcoming exam','Starts '+date(i.at),'events','Competitions'],
      live:['Live now','Closes '+date(i.detail),'events','Competitions']
    }[i.kind];
    return `<article class="card spaced ${i.read?'':'unseen'}">
      <span class="tag">${i.read?'':'New &middot; '}${label}</span>
      <h2>${esc(i.title)}</h2><p>${esc(text)}</p>
      ${['support','announcement'].includes(i.kind)?`<small>${date(i.at)}</small>`:''}
      <div class="actions">
        ${action?`<button class="btn" data-do="${action}">${link}</button>`:''}
        ${i.read?'':`<button class="btn outline" data-read="${i.id}">Mark as read</button>`}
      </div></article>`;
  };
  view.innerHTML=`<section class="bank access inbox">
    <div class="section-head"><h1>${admin?'Announcements':'Notifications'}</h1>
    <button class="btn outline" data-do="notifications">Refresh</button></div>
    ${admin?`<form class="card">
      <p>Published announcements appear in every student’s inbox.</p>
      <label>Title<input name="title" required maxlength="100"></label>
      <label>Message<textarea name="message" required maxlength="1500" rows="4"></textarea></label>
      <label>Days visible<input name="days" type="number" min="1" max="30" value="7" required></label>
      <button class="btn" type="submit">Publish announcement</button></form>
      <h2 class="spaced">Active announcements (${items.length})</h2>
      ${items.map(i=>`<article class="card spaced"><h3>${esc(i.title)}</h3><p>${esc(i.message)}</p>
        <p>Expires ${date(i.expires)}</p><button class="btn outline" data-withdraw="${i.id}">Withdraw</button></article>`).join('')}`:
      `<div class="actions"><strong role="status">${unseen.length} unread</strong>
      ${unseen.length?'<button class="btn outline" data-read="all">Mark all as read</button>':''}</div>
      ${[...unseen,...items.filter(i=>i.read)].map(card).join('')||'<p class="spaced">No current notifications.</p>'}`}
    </section>`;
  const root=view.querySelector('.inbox');
  root.onsubmit=e=>{
    e.preventDefault();
    const body=Object.fromEntries(new FormData(e.target));
    body.days=Number(body.days);
    if(confirm('Publish to all student inboxes?'))run(async()=>{await api(path,body);await refresh();});
  };
  root.onclick=e=>{
    const {read,withdraw}=e.target.dataset;
    if(withdraw&&confirm('Remove this announcement from student inboxes?'))
      run(async()=>{await api(path,{id:withdraw},'DELETE');await refresh();});
    if(read)run(async()=>{
      const ids=read==='all'?unseen.map(i=>i.id):[read];
      for(let i=0;i<ids.length;i+=200)await api(path,{ids:ids.slice(i,i+200)},'PUT');
      await refresh();
    });
  };
}
