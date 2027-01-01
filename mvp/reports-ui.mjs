import {renderContext} from './formats.mjs';
const letters='ABCD';
export function correctionNote(q,note,esc){
  return note?`<div class="notice"><b>Approved correction · ${letters[note.correct]}. ${esc(q.options[note.correct])}</b>
    <p>${esc(note.explanation)}</p><p>The original score is unchanged.</p></div>`:'';
}
function choices(q,selected,excludeKey,esc){
  return q.options.map((o,i)=>excludeKey&&i===q.correct?'':`<option value="${i}" ${selected===i?'selected':''}>${letters[i]}. ${esc(o)}</option>`).join('');
}
function question(q,esc){
  return `${renderContext(q)}<h3>${esc(q.prompt)}</h3><ol type="A">${q.options.map((o,i)=>`<li>${esc(o)}${i===q.correct?' · Original key':''}</li>`).join('')}</ol><p>${esc(q.explanation)}</p>`;
}
export function reportForm(view,api,run,esc,attempt,q){
  view.innerHTML=`<section class="bank"><form class="card"><h1>Report a question</h1>
    ${question(q,esc)}
    <label>Issue <select name="kind"><option value="key">Challenge answer key</option><option value="explanation">Explanation</option><option value="wording">Wording</option><option value="other">Other</option></select></label>
    <label id="proposed">Suggested answer <select name="proposed" required><option value="">Choose an option</option>${choices(q,null,true,esc)}</select></label>
    <label>Reason and supporting evidence<textarea name="reason" required maxlength="1500" rows="4"></textarea></label>
    <div class="actions"><button class="btn">Submit report</button><button type="button" class="btn outline" data-do="open" data-id="${attempt}">Cancel</button></div>
    </form></section>`;
  const form=view.querySelector('form');
  form.elements.kind.onchange=()=>{
    form.querySelector('#proposed').hidden=form.elements.proposed.disabled=form.elements.kind.value!=='key';
  };
  form.onsubmit=e=>{
    e.preventDefault();
    run(async()=>{
      const {kind,reason,proposed}=form.elements;
      await api('/reports',{attempt,question:q.id,kind:kind.value,reason:reason.value,proposed:Number(proposed.value)});
      await openReports(view,api,run,esc,false);
    });
  };
  window.scrollTo(0,0);
}
export async function openReports(view,api,run,esc,queue){
  const items=await api(queue?'/reports/queue':'/reports');
  const refresh=()=>openReports(view,api,run,esc,queue);
  view.innerHTML=`<section class="bank"><div class="section-head"><h1>${queue?'Review reports':'My reports'}</h1>
    <button class="btn outline" data-do="${queue?'queue':'reports'}">Refresh</button></div>
    <p>Approved corrections appear alongside the original answer. Scores are preserved.</p>
    ${items.map(r=>{
      const {q,impact}=r;
      const canAct=r.canReview&&['open','pending'].includes(r.status);
      return `<article class="card spaced"><span class="tag">${r.status} · ${r.kind==='key'?'Answer challenge':r.kind}</span>
        <p class="muted">${esc(r.title)} · Question v${q.revision??1}</p>${question(q,esc)}
        <p><b>Report</b> ${esc(r.reason)}</p>
        ${r.proposed!==undefined?`<p>Suggested answer · ${letters[r.proposed]}</p>`:''}
        ${r.fix?`<p><b>Proposed correction · ${letters[r.fix.correct]}</b> ${esc(r.fix.explanation)}</p>`:''}
        ${r.decision?`<p>Decision · ${esc(r.decision)}</p>`:''}
        ${correctionNote(q,r.correction,esc)}
        ${impact?`<p class="notice">${impact.completed} completed attempts · ${impact.active} active${impact.changed===null?'':' · '+impact.changed+' grades would change with this key'}</p>`:''}
        ${!queue?`<button class="btn outline" data-do="open" data-id="${r.attempt}">Review attempt</button>`:''}
        ${queue&&!canAct&&['open','pending'].includes(r.status)?'<p>Waiting for another reviewer.</p>':''}
        ${canAct?`<form data-id="${r.id}">
          ${r.status==='open'?`<label>Reviewed answer <select name="correct">${choices(q,r.proposed??q.correct,false,esc)}</select></label>`:''}
          <label>New explanation or reason for dismissal<textarea name="note" maxlength="1500" rows="3" required></textarea></label>
          <div class="actions">${r.status==='open'?'<button class="btn" value="propose">Send for second review</button>':'<button class="btn" value="approve" formnovalidate>Approve correction</button>'}
          <button class="btn outline" value="dismiss">Dismiss report</button></div></form>`:''}
      </article>`;
    }).join('')||'<p class="notice">No reports yet.</p>'}</section>`;
  for(const form of view.querySelectorAll('form[data-id]')){
    form.onsubmit=e=>{
      e.preventDefault();
      const item=items.find(r=>r.id===form.dataset.id);
      const note=form.elements.note.value;
      run(async()=>{
        await api('/reports/'+item.id,{action:e.submitter.value,revision:item.revision,
          correct:Number(form.elements.correct?.value),reason:note,explanation:note});
        await refresh();
      });
    };
  }
  window.scrollTo(0,0);
}

export function retryQuestion(q,corrections){
  const note=corrections?.find(n=>n.question===q.id);
  return note?{...q,correct:note.correct,explanation:note.explanation,corrected:true}:q;
}
export function revisionFeedback(q,choice){
  return choice===q.correct?'Correct.':'Incorrect. You chose '+letters[choice]+'. The correct answer is '+letters[q.correct]+'. '+q.options[q.correct];
}
