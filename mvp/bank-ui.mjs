import {formats,renderContext} from './formats.mjs';
export function filterQuestions(items,status,term,difficulty){
  const words=term.trim().toLowerCase().split(/\s+/);
  return items.filter(({id,status:state,question:q})=>{
    if(status&&state!==status||difficulty&&(q.difficulty||'unrated')!==difficulty)return false;
    const text=[id,q.subject,q.topic,q.prompt,q.source,...q.options].join(' ').toLowerCase();
    return words.every(word=>text.includes(word));
  });
}

export async function openBank(view,api,run,esc){
  const {items,canCreate}=await api('/bank');
  const letters=['A','B','C','D'];
  const labels={edit:'Edit draft',submit:'Send for review',approve:'Approve',return:'Request changes',archive:'Archive'};
  const control=(action,label)=>`<button type="button" class="btn ${['approve','new','submit'].includes(action)?'':'outline'}" data-bank="${action}">${label}</button>`;
  const refresh=()=>openBank(view,api,run,esc);
  const change=async(item,action,extra={})=>{
    await api('/bank/'+item.id,{revision:item.revision,action,...extra});
    await refresh();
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
    <p class="muted">A second person must approve each question. Approval keeps it in the bank until a mock is published.</p>
    <div class="actions"><label>Filter by status <select>
    <option value="">All questions</option><option value="draft">Draft</option><option value="review">In review</option>
    <option value="approved">Approved</option><option value="archived">Archived</option></select></label>
    <label>Difficulty <select id="level"><option value="">All levels</option>
    ${[...new Set(items.map(i=>i.question.difficulty||'unrated'))].sort().map(level=>`<option>${esc(level)}</option>`).join('')}</select></label>
    <label>Search questions<input type="search" id="search-bank" placeholder="Reference, topic or text"></label>
    ${control('refresh','Refresh')}</div>
    <p role="status" id="matches"></p>
    <div class="bank-list"></div></section>`;
  const section=view.querySelector('.bank');
  const filter=section.querySelector('select');
  const search=section.querySelector('#search-bank'),level=section.querySelector('#level');
  function render(){
    const matches=filterQuestions(items,filter.value,search.value,level.value);
    section.querySelector('#matches').textContent=matches.length+' of '+items.length+' questions';
    section.querySelector('.bank-list').innerHTML=matches.map(item=>{
      const q=item.question;
      return `<article class="card spaced" data-item="${item.id}">
        <small>Ref ${esc(item.id.slice(0,8))}</small>
        <span class="tag">${item.status==='review'?'In review':item.status} · v${item.revision}</span>
        <p class="muted">${esc(q.subject)} / ${esc(q.topic)} · ${q.difficulty||'unrated'}</p>${renderContext(q)}<h3>${esc(q.prompt)}</h3>
        <ol type="A">${q.options.map((text,i)=>`<li>${esc(text)}${i===q.correct?' <strong>· Correct</strong>':''}</li>`).join('')}</ol>
        <p>${esc(q.explanation)}</p><p class="muted">Source · ${esc(q.source)}</p>
        ${item.feedback?`<p class="notice">Requested changes · ${esc(item.feedback)}</p>`:''}
        <div class="actions">${item.actions.map(action=>control(action,labels[action])).join('')}${control('history','Revision history')}</div>
        <div class="history"></div>
        </article>`;
    }).join('')||'<p class="spaced">No questions in this view.</p>';
  }
  filter.onchange=level.onchange=render;
  search.oninput=render;
  section.onclick=e=>{
    const action=e.target.closest('[data-bank]')?.dataset.bank;
    if(!action)return;
    if(action==='import')return run(async()=>{
      const {openImport}=await import('./csv-ui.mjs');
      openImport(view,api,run,refresh,esc);
    });
    if(action==='new')return editor();
    if(action==='refresh')return run(refresh);
    const item=items.find(x=>x.id===e.target.closest('article').dataset.item);
    if(action==='history'){
      const area=e.target.closest('article').querySelector('.history');
      if(area.childElementCount)return area.replaceChildren();
      return run(async()=>{
        const rows=await api('/bank/'+item.id+'/history');
        area.innerHTML=rows.map(({revision,event,changed,question:q})=>
          `<details><summary>v${revision} · ${esc(event)} · ${new Date(changed).toLocaleString()}</summary>
          ${renderContext(q)}<p>${esc(q.prompt)}</p><p>Key · ${letters[q.correct]}. ${esc(q.options[q.correct])}</p><p>${esc(q.explanation)}</p></details>`).join('');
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
