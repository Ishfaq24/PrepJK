import {formats,renderContext} from './formats.mjs';
export function filterQuestions(items,status,term,difficulty){
  const words=term.trim().toLowerCase().split(/\s+/);
  return items.filter(({id,status:state,question:q})=>{
    if(status&&state!==status||difficulty&&(q.difficulty||'unrated')!==difficulty)return false;
    const text=[id,q.subject,q.topic,q.prompt,q.source,...q.options].join(' ').toLowerCase();
    return words.every(word=>text.includes(word));
  });
}

export async function reviewBatch(api,items,action,note=''){
  const field={approve:'rights',return:'feedback',submit:null}[action];
  if(!['approve','return','submit'].includes(action)||!items.length||items.length>20||
    new Set(items.map(i=>i.id)).size!==items.length||items.some(i=>!i.actions.includes(action)))
    throw Error('Select up to 20 eligible questions.');
  if(field&&(!note.trim()||note.trim().length>(field==='rights'?500:1000)))
    throw Error('Enter a valid '+(field==='rights'?'usage rights reference.':'revision request.'));
  if(action==='approve'&&items.some(i=>![0,1,2,3].includes(i.reviewAnswer)))
    throw Error('Choose an answer for every selected question.');
  const saved=[],failed=[];
  for(const item of items){
    try{
      saved.push(await api('/bank/'+item.id,{action,revision:item.revision,...(action==='approve'?{reviewAnswer:item.reviewAnswer}:{}),...(field?{[field]:note.trim()}:{})}));
    }catch(error){
      if(![400,403,404,409].includes(error.status))
        return {saved,failed,uncertain:item.id};
      failed.push(item.id.slice(0,8)+' - '+error.message);
    }
  }
  return {saved,failed};
}

export async function openBank(view,api,run,esc,filterRow){
  const {items,canCreate}=await api('/bank');
  const letters=['A','B','C','D'];
  const labels={edit:'Edit draft',submit:'Send for review',approve:'Approve',return:'Request changes',archive:'Archive'};
  const control=(action,label)=>`<button type="button" class="btn ${['approve','new','submit'].includes(action)?'':'outline'}" data-bank="${action}">${label}</button>`;
  const refresh=()=>openBank(view,api,run,esc,filterRow);
  const change=async(item,action,extra={})=>{
    const result=await api('/bank/'+item.id,{revision:item.revision,action,...extra});
    await refresh();
    if(result.disagreement)view.querySelector('#decision').textContent='Answer mismatch. Returned to the author for correction.';
  };
  function editor(item){
    const q=item?.question??{};
    const field=(name,title,value='',limit=100)=>`<label>${title}<textarea required name="${name}" maxlength="${limit}" rows="${limit>500?3:1}">${esc(value)}</textarea></label>`;
    view.innerHTML=`<section class="bank instructions"><form class="card">
      <h1>${item?'Edit draft':'New question'}</h1>
      ${item?.feedback?`<p class="notice">${esc(item.feedback)}</p>`:''}
      <div class="bank-fields">${field('subject','Subject',q.subject)}${field('topic','Topic',q.topic)}</div>
      <label>Difficulty<select name="difficulty">${['unrated','easy','medium','hard'].map(level=>
        `<option value="${level}" ${level===q.difficulty?'selected':''}>${level}</option>`).join('')}</select></label>
      <label>Question format<select name="format">${Object.entries(formats).map(([id,[label]])=>
        `<option value="${id}" ${id===q.format?'selected':''}>${label}</option>`).join('')}</select></label>
      <div class="context-editor"><p class="muted"></p>
        ${field('context','Supporting text',q.context,8000)}
        <details><summary>Preview supporting text</summary><div class="preview"></div></details>
      </div>
      ${field('prompt','Question',q.prompt,2000)}
      <div class="bank-fields">${letters.map((letter,i)=>field('choice'+i,'Option '+letter,q.options?.[i],500)).join('')}</div>
      <label>Correct answer <select name="correct" required><option value="">Choose an option</option>
      ${letters.map((l,i)=>`<option value="${i}" ${q.correct===i?'selected':''}>${l}</option>`).join('')}</select></label>
      ${field('explanation','Explanation',q.explanation,3000)}
      ${field('source','Source or original authorship',q.source,500)}
      <div class="actions"><button class="btn" type="submit">Save draft</button>${control('cancel','Cancel')}</div>
      </form></section>`;
    const form=view.querySelector('form');
    const format=form.elements.format,context=form.elements.context;
    const panel=form.querySelector('.context-editor');
    function showContext(){
      panel.hidden=context.disabled=format.value==='single';
      panel.querySelector('p').textContent=formats[format.value][1];
      panel.querySelector('.preview').innerHTML=renderContext({format:format.value,context:context.value});
    }
    format.onchange=context.oninput=showContext;
    showContext();
    form.querySelector('[data-bank]').onclick=()=>run(refresh);
    form.onsubmit=e=>{
      e.preventDefault();
      const data=new FormData(form);
      const question={difficulty:data.get('difficulty'),format:data.get('format'),context:data.get('context'),subject:data.get('subject'),topic:data.get('topic'),prompt:data.get('prompt'),
        options:letters.map((_,i)=>data.get('choice'+i)),correct:Number(data.get('correct')),
        explanation:data.get('explanation'),source:data.get('source')};
      run(async()=>{
        if(item)return change(item,'edit',{question});
        await api('/bank',{question});
        await refresh();
      });
    };
    window.scrollTo(0,0);
  }
  view.innerHTML=`<section class="bank"><div class="section-head"><h1>Question bank</h1>
    ${canCreate?control('import','Import CSV')+control('new','New question'):''}</div>
    <p class="muted">Choose your answer independently. A mismatch returns the question to its author. Approval keeps it in the bank until a mock is published.</p>
    <div class="actions"><label>Filter by status <select>
    <option value="">All questions</option><option value="draft">Draft</option><option value="review">In review</option>
    <option value="approved">Approved</option><option value="archived">Archived</option></select></label>
    <label>Difficulty <select id="level"><option value="">All levels</option>
    ${[...new Set(items.map(i=>i.question.difficulty||'unrated'))].sort().map(level=>`<option>${esc(level)}</option>`).join('')}</select></label>
    <label>Subject <select id="bank-subject"><option value="">All subjects</option>
    ${[...new Set(items.map(i=>i.question.subject))].sort().map(s=>`<option>${esc(s)}</option>`).join('')}</select></label>
    <label>Search questions<input type="search" id="search-bank" placeholder="Reference, topic or text"></label>
    ${control('refresh','Refresh')}</div>
    <section class="card review-tools">
      <h2>Bulk review</h2>
      <label>Queue <select id="queue"><option value="">Browse all</option>
      ${['submit','approve','return'].map(a=>`<option value="${a}">${labels[a]} (${items.filter(i=>i.actions.includes(a)).length})</option>`).join('')}</select></label>
      <div id="batch-tools" hidden>
        <p>Check each answer and source. The same decision applies to every selected question. Changing filters or pages clears the selection.</p>
        <label id="batch-label"><span></span><textarea rows="2"></textarea></label>
        <div class="actions">${control('page','Select page')}${control('apply','Apply')}</div>
      </div>
      <p role="status" id="decision"></p>
    </section>
    <p role="status" id="matches"></p>
    <div class="actions">${control('prev','Previous')}${control('next','Next')}</div>
    <div class="bank-list"></div></section>`;
  const section=view.querySelector('.bank');
  const filter=section.querySelector('select');
  const search=section.querySelector('#search-bank'),level=section.querySelector('#level');
  const get=s=>section.querySelector(s);
  const subject=get('#bank-subject'),queue=get('#queue'),note=get('#batch-label textarea');
  const apply=get('[data-bank=apply]'),pageButton=get('[data-bank=page]');
  let page=0,visible=[];
  const selected=()=>visible.filter(i=>get('[data-item="'+i.id+'"] [data-pick]')?.checked);
  function count(){
    const n=selected().length;
    apply.disabled=!n;
    apply.textContent=labels[queue.value]+' ('+n+')';
    pageButton.disabled=!visible.length;
    pageButton.textContent=n&&n===visible.length?'Clear page':'Select page';
  }
  function render(){
    const mode=queue.value;
    const matches=filterQuestions(items,filter.value,search.value,level.value).filter(i=>
      (!subject.value||subject.value===i.question.subject)&&(!mode||i.actions.includes(mode)));
    page=Math.min(page,Math.max(0,Math.ceil(matches.length/20)-1));
    visible=matches.slice(page*20,page*20+20);
    get('[data-bank=prev]').disabled=!page;
    get('[data-bank=next]').disabled=(page+1)*20>=matches.length;
    get('#batch-tools').hidden=!mode;
    get('#batch-label').hidden=mode==='submit';
    get('#batch-label span').textContent=mode==='approve'?'Usage rights reference for selected questions':'Changes requested from authors';
    note.maxLength=mode==='approve'?500:1000;
    for(const option of queue.options)if(option.value)
      option.textContent=labels[option.value]+' ('+items.filter(i=>i.actions.includes(option.value)).length+')';
    get('#matches').textContent=matches.length+' of '+items.length+' questions'+(visible.length?' | Showing '+(page*20+1)+' to '+(page*20+visible.length):'');
    section.querySelector('.bank-list').innerHTML=visible.map(item=>{
      const q=item.question;
      return `<article class="card spaced" data-item="${item.id}">
        ${mode?'<label><input type="checkbox" data-pick> Select for '+labels[mode].toLowerCase()+'</label>':''}
        <small>Ref ${esc(item.id.slice(0,8))}</small>
        <span class="tag">${item.status==='review'?'In review':item.status} · v${item.revision}</span>
        <p class="muted">${esc(q.subject)} / ${esc(q.topic)} · ${q.difficulty||'unrated'}</p>${renderContext(q)}<h3>${esc(q.prompt)}</h3>
        <ol type="A">${q.options.map((text,i)=>`<li>${esc(text)}${i===q.correct?' <strong>· Correct</strong>':''}</li>`).join('')}</ol>
        ${q.explanation?'<p>'+esc(q.explanation)+'</p>':''}<p class="muted">Source · ${esc(q.source)}</p>
        ${item.feedback?`<p class="notice">Requested changes · ${esc(item.feedback)}</p>`:''}
        ${item.rights?'<p>Usage rights &mdash; '+esc(item.rights)+'</p>':item.status==='approved'?'<p>Usage rights need review before reuse.</p>':''}
        ${item.actions.includes('approve')?`<label>Your independent answer<select data-answer required><option value="">Choose an answer</option>${letters.map((l,i)=>'<option value="'+i+'">'+l+'</option>').join('')}</select></label><label>Usage rights reference<input data-rights required maxlength="500" placeholder="Original work, licence URL or permission record"></label>`:''}
        <div class="actions">${item.actions.map(action=>control(action,labels[action])).join('')}${item.actions.includes('approve')?'':control('history','Revision history')}</div>
        <div class="history"></div>
        </article>`;
    }).join('')||'<p class="spaced">No questions in this view.</p>';
    count();
  }
  for(const [select,name] of [[filter,'Status'],[level,'Difficulty'],[subject,'Subject'],[queue,'Queue']])
    filterRow?.(select,name);
  section.onchange=e=>{if(e.target.matches('[data-pick]'))count();};
  filter.onchange=level.onchange=subject.onchange=search.oninput=queue.onchange=e=>{
    if(e.target===queue){
      filter.value='';
      filter.dispatchEvent(new Event('change'));
      return;
    }
    page=0;
    note.value='';
    get('#decision').textContent='';
    render();
  };
  section.onclick=e=>{
    const action=e.target.closest('[data-bank]')?.dataset.bank;
    if(!action)return;
    if(action==='prev'||action==='next'){
      page+=action==='prev'?-1:1;
      note.value='';
      render();
      return;
    }
    if(action==='page'){
      const checked=selected().length!==visible.length;
      for(const box of section.querySelectorAll('[data-pick]'))box.checked=checked;
      return count();
    }
    if(action==='apply'){
      const batch=selected(),mode=queue.value;
      if(mode!=='submit'&&!note.value.trim()){
        get('#decision').textContent='Complete the field above before continuing.';
        return note.focus();
      }
      if(mode==='approve'){
        for(const item of batch){
          const choice=get('[data-item="'+item.id+'"] [data-answer]');
          if(!choice.reportValidity())return;
          item.reviewAnswer=Number(choice.value);
        }
      }
      if(!confirm(labels[mode]+' for '+batch.length+' questions? Each change is recorded separately.'))return;
      return run(async()=>{
        const result=await reviewBatch(api,batch,mode,note.value);
        for(const item of result.saved){
          const index=items.findIndex(i=>i.id===item.id);
          if(!canCreate)items.splice(index,1);
          else items[index]=item;
        }
        note.value='';
        render();
        get('#decision').textContent=[result.saved.length+' updated. '+result.failed.length+' rejected. '+result.saved.filter(i=>i.disagreement).length+' returned for answer mismatch.',...result.failed,
          result.uncertain?'Stopped at '+result.uncertain.slice(0,8)+'. Refresh to verify before retrying.':''].join('\n');
      });
    }
    if(action==='import')return run(async()=>{
      const {openImport}=await import('./csv-ui.mjs');
      openImport(view,api,run,refresh,esc);
    });
    if(action==='new')return editor();
    if(action==='refresh')return run(refresh);
    const item=items.find(x=>x.id===e.target.closest('article').dataset.item);
    if(action==='approve'){
      const input=e.target.closest('article').querySelector('[data-rights]');
      input.value=input.value.trim();
      if(!input.reportValidity())return;
      const choice=e.target.closest('article').querySelector('[data-answer]');
      if(!choice.reportValidity())return;
      return run(()=>change(item,action,{rights:input.value,reviewAnswer:Number(choice.value)}));
    }
    if(action==='history'){
      const area=e.target.closest('article').querySelector('.history');
      if(area.childElementCount)return area.replaceChildren();
      return run(async()=>{
        const rows=await api('/bank/'+item.id+'/history');
        area.innerHTML=rows.map(({revision,event,changed,feedback,question:q})=>
          `<details><summary>v${revision} · ${esc(event)} · ${new Date(changed).toLocaleString()}</summary>
          ${feedback?'<p>'+esc(feedback)+'</p>':''}${renderContext(q)}<p>${esc(q.prompt)}</p><p>Key · ${letters[q.correct]}. ${esc(q.options[q.correct])}</p><p>${esc(q.explanation)}</p></details>`).join('');
      });
    }
    if(action==='edit')return editor(item);
    if(action==='archive'&&!confirm('Archive this question? Its history will be retained.'))return;
    const feedback=action==='return'?prompt('What should the author change?'):undefined;
    if(feedback===null)return;
    run(()=>change(item,action,{feedback}));
  };
  render();
}
