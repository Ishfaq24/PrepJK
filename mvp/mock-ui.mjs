import {identity,levels,coverage,generate,topicKey,distribution,matchesPlan} from './planner.mjs';
import {renderContext} from './formats.mjs';
export async function publishDrafts(api,drafts){
  const published=[],failed=[];
  for(const draft of drafts){
    try{
      await api('/mocks/'+draft.id,{action:'publish',revision:draft.revision});
      published.push(draft.title);
    }catch(error){
      if(![400,404,409].includes(error.status))
        throw Error(published.length+' published before interruption. Refresh and verify the list before retrying. '+error.message);
      failed.push(draft.title+' (v'+draft.revision+') - '+error.message);
    }
  }
  return {published,failed};
}

export async function openMocks(view,api,run,esc){
  const mocks=await api('/mocks');
  const refresh=()=>openMocks(view,api,run,esc);
  const button=(action,text,secondary=false)=>
    `<button type="button" class="btn ${secondary?'outline':''}" data-mock="${action}">${text}</button>`;
  async function edit(mock){
    const {items}=await api('/bank');
    const exams=(await api('/exams')).filter(e=>!e.archived);
    const key=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
    const missingExam=mock?.exam&&!exams.some(e=>e.id===mock.exam.id);
    const selectedExam=()=>exams.find(e=>e.id===form.elements.examId.value);
    const approved=items.filter(item=>item.status==='approved');
    const selected=new Set(mock?.questions.map(q=>q.id));
    const choices=new Map(approved.map(item=>[item.id,item.question]));
    const order=[...new Set([...selected,...choices.keys()])].filter(id=>choices.has(id));
    view.innerHTML=`<section class="bank"><form class="card">
      <span class="tag">Draft</span><h1>${mock?'Edit mock':'New mock'}</h1>
      <label>Test title<textarea name="title" rows="1" maxlength="120" required>${esc(mock?.title??'')}</textarea></label>
      <label>Exam and syllabus <select name="examId">
      ${missingExam?'<option value="missing" selected disabled>Choose a replacement exam</option>':''}
      <option value="">General practice</option>
      ${exams.map(e=>`<option value="${e.id}" ${mock?.exam?.id===e.id?'selected':''}>${esc(e.name)} · v${e.revision}</option>`).join('')}
      </select></label>
      ${mock?.exam&&!exams.some(e=>e.id===mock.exam.id&&e.revision===mock.exam.revision)?'<p class="notice">The original syllabus changed or was archived. Review the exam selection before saving.</p>':''}
      <div class="bank-fields">
        <label>Duration in minutes <input name="minutes" type="number" required min="1" max="600" value="${mock?.minutes??60}"></label>
        <label>Marks per correct answer <input name="marks" type="number" required min="0.01" max="100" step="0.01" value="${mock?.marks??1}"></label>
        <label>Penalty per wrong answer <input name="penalty" type="number" required min="0" max="100" step="0.01" value="${mock?.penalty??0.25}"></label>
      </div>
      <label><input type="checkbox" id="full-length"> Full-length practice (require 120 questions)</label>
      <p>Starts with 120 minutes, +1 correct and -0.25 wrong. Adjust for your exam.</p>
      <h2>Question distribution</h2>
      <p>Enter the number to select for each difficulty. Numbers after the slash show available questions. Leave a field blank for zero.</p>
      <div class="quota-grid"></div>
      <div class="actions"><button type="button" class="btn" id="generate">Generate selection</button>
      <button type="button" class="btn outline" id="manual">Use manual selection</button></div>
      <p role="alert" id="shortage" hidden></p>
      <div class="coverage" aria-live="polite"></div>
      <h2>Approved questions</h2>
      ${[...selected].some(id=>!choices.has(id))?'<p class="notice">Some questions are no longer approved. Saving will remove them from this draft.</p>':''}
      ${order.length?'<p>Questions appear in the order shown. Select up to 300.</p>':'<p class="notice">No approved questions yet. Submit a draft in the question bank and have a second person approve it.</p>'}
      ${order.map(id=>{
        const q=choices.get(id);
        return `<label class="mock-choice"><input name="ids" type="checkbox" value="${id}" ${selected.has(id)?'checked':''}>
        <span><small>${esc(q.subject)} · ${esc(q.topic)} · ${q.difficulty||'unrated'}</small><br>${esc(q.prompt)}${q.context?`<br><small class="choice-context">${esc(q.context)}</small>`:''}</span></label>`;
      }).join('')}
      <output aria-live="polite"></output>
      <div class="actions"><button class="btn" type="submit">Save draft</button>${button('cancel','Cancel',true)}</div>
    </form></section>`;
    const form=view.querySelector('form');
    const save=form.querySelector('[type=submit]');
    const grid=form.querySelector('.quota-grid');
    const alert=form.querySelector('#shortage');
    const boxes=[...form.querySelectorAll('[name=ids]')];
    let topics=[],automatic=!!mock?.plan;
    function buildGrid(plan=[]){
      const exam=selectedExam();
      topics=coverage(exam,[...choices.values()]);
      grid.innerHTML=topics.map((t,i)=>`<fieldset><legend>${esc(t.subject)} / ${esc(t.topic)}</legend>
        <div>${levels.map(level=>{
          const count=plan.find(row=>topicKey(row)===topicKey(t)&&row.difficulty===level)?.count;
          return `<label>${level}<span><input type="number" min="0" max="300" step="1" placeholder="0" value="${count??''}" data-row="${i}" data-level="${level}"> / ${t.counts[level]}</span></label>`;
        }).join('')}</div></fieldset>`).join('')||'<p>No approved questions available.</p>';
    }
    buildGrid(mock?.plan??[]);
    function readPlan(){
      return [...grid.querySelectorAll('input')].filter(el=>el.value!==''&&el.valueAsNumber!==0).map(el=>{
        const {subject,topic}=topics[el.dataset.row];
        return {subject,topic,difficulty:el.dataset.level,count:el.valueAsNumber};
      });
    }
    const full=form.querySelector('#full-length');
    form.oninput=event=>{
      if(event?.target===full&&full.checked){
        form.elements.minutes.value=120;
        form.elements.marks.value=1;
        form.elements.penalty.value=0.25;
      }
      if(event?.target===form.elements.examId){
        automatic=false;
        buildGrid();
      }
      if(event&&grid.contains(event.target))automatic=true;
      alert.hidden=true;
      const exam=selectedExam();
      let eligible=0;
      for(const box of form.querySelectorAll('[name=ids]')){
        const q=choices.get(box.value);
        const match=!exam||exam.subjects.some(s=>key(s.name)===key(q.subject)&&s.topics.some(t=>key(t)===key(q.topic)));
        box.disabled=!match;
        box.closest('label').hidden=!match;
        if(match)eligible++;
      }
      const picked=boxes.filter(b=>b.checked&&!b.disabled).map(b=>choices.get(b.value));
      const count=picked.length;
      const plan=readPlan();
      const targets=plan.reduce((sum,p)=>sum+p.count,0);
      const repeats=count-new Set(picked.map(identity)).size;
      const satisfied=!automatic||(count>0&&matchesPlan(plan,picked));
      const covered=new Set(picked.map(topicKey));
      const gaps=topics.filter(t=>!covered.has(topicKey(t)));
      const counts=distribution(picked);
      const summary=levels.map(level=>level+' '+counts.filter(c=>c.difficulty===level).reduce((n,c)=>n+c.count,0)).join(' · ');
      form.querySelector('.coverage').innerHTML=`<p><strong>${covered.size} / ${topics.length} ${exam?'syllabus':'bank'} topics covered</strong> · ${count} selected</p>
        <p>${summary}</p><p>${automatic?targets+' requested · '+(satisfied?'Distribution matched':'Generate a matching selection before saving.'):'Manual selection'}</p>
        ${gaps.length?`<details><summary>Uncovered topics (${gaps.length})</summary>${gaps.map(t=>`<p>${esc(t.subject)} / ${esc(t.topic)}</p>`).join('')}</details>`:''}`;
      const total=count*Math.round(form.elements.marks.valueAsNumber*100)/100;
      form.querySelector('output').textContent=eligible+' eligible · '+count+' selected · '+(Number.isFinite(total)?total:0)+' marks';
      if(full.checked)form.querySelector('output').textContent+=' | '+count+' / 120 required';
      if(repeats)form.querySelector('output').textContent+=' | Remove '+repeats+' repeated question(s) with matching prompt and context.';
      save.disabled=repeats>0||(full.checked&&count!==120)||!satisfied||count===0||count>300||form.elements.examId.value==='missing';
    };
    form.querySelector('#generate').onclick=()=>{
      automatic=true;
      form.oninput();
      try{
        const ids=new Set(generate(approved,selectedExam(),readPlan()));
        for(const box of boxes)box.checked=ids.has(box.value);
        form.oninput();
      }catch(error){
        alert.textContent=error.message;
        alert.hidden=false;
      }
    };
    form.querySelector('#manual').onclick=()=>{
      automatic=false;
      buildGrid();
      form.oninput();
    };
    form.oninput();
    form.querySelector('[data-mock]').onclick=()=>run(refresh);
    form.onsubmit=e=>{
      e.preventDefault();
      if(save.disabled)return;
      const data=new FormData(form);
      run(async()=>{
        await api(mock?'/mocks/'+mock.id:'/mocks',{action:'save',revision:mock?.revision,
          plan:automatic?readPlan():null,examId:data.get('examId'),examRevision:selectedExam()?.revision,title:data.get('title'),minutes:Number(data.get('minutes')),marks:Number(data.get('marks')),
          penalty:Number(data.get('penalty')),ids:data.getAll('ids')});
        await refresh();
      });
    };
    window.scrollTo(0,0);
  }
  view.innerHTML=`<section class="bank">
    <div class="section-head"><h1>Manage mocks</h1>${button('new','New mock')}</div>
    <p>Publishing makes a test available to students. Unpublish to edit it. Existing attempts keep their original questions and rules.</p>
    <div class="actions">${button('refresh','Refresh',true)}${button('batch','Publish selected (0)')}</div>
    <p role="status" id="batch-result"></p>
    ${mocks.map(m=>`<article class="card spaced" data-id="${m.id}">
      ${m.status==='draft'&&!m.correctionCount?`<label><input type="checkbox" data-select> Select ${esc(m.title)} for publication</label>`:''}
      <span class="tag">${m.status} · v${m.revision}</span><h2>${esc(m.title)}</h2>
      ${m.correctionCount?`<p class="notice">${m.correctionCount} question(s) have approved corrections. ${m.status==='published'?'Unpublish this version, then edit, save and republish to use the new keys.':'Edit and save this draft to apply the latest keys.'}</p>`:''}
      <p>${m.exam?esc(m.exam.name)+' · Syllabus v'+m.exam.revision:'General practice'}</p>
      <p>${m.questions.length} questions · ${m.minutes} min · +${m.marks} correct · −${m.penalty} wrong</p>
      ${m.plan?`<details><summary>Saved distribution</summary>${m.plan.map(p=>`<p>${esc(p.subject)} / ${esc(p.topic)} · ${p.difficulty} × ${p.count}</p>`).join('')}</details>`:''}
      <details><summary>Preview questions and answers</summary><ol>${m.questions.map(q=>`<li>${renderContext(q)}${esc(q.prompt)}<br><strong>${esc(q.options[q.correct])}</strong></li>`).join('')}</ol></details>
      <div class="actions">${m.status==='published'?button('unpublish','Unpublish',true):button('edit','Edit draft',true)+button('publish','Publish')}</div>
    </article>`).join('')||'<p class="notice">No mocks yet. Create one from approved questions.</p>'}
  </section>`;
  const list=view.querySelector('.bank');
  const batch=list.querySelector('[data-mock=batch]');
  const selected=()=>Array.from(list.querySelectorAll('[data-select]:checked'),box=>
    mocks.find(m=>m.id===box.closest('article').dataset.id));
  list.onchange=()=>{
    const count=selected().length;
    batch.disabled=!count;
    batch.textContent='Publish selected ('+count+')';
  };
  list.onchange();
  list.onclick=e=>{
    const action=e.target.closest('[data-mock]')?.dataset.mock;
    if(!action)return;
    if(action==='refresh')return run(refresh);
    if(action==='batch'){
      const drafts=selected();
      if(!drafts.length||!confirm('Publish these mocks to students? Each publishes independently. A failed draft will not undo successful publications.\n\n'+drafts.map(m=>m.title+' (v'+m.revision+')').join('\n')))return;
      return run(async()=>{
        const {published,failed}=await publishDrafts(api,drafts);
        await refresh();
        view.querySelector('#batch-result').textContent=[published.length+' published, '+failed.length+' skipped.',...failed].join('\n');
      });
    }
    if(action==='new')return run(()=>edit());
    const mock=mocks.find(m=>m.id===e.target.closest('article').dataset.id);
    if(action==='edit')return run(()=>edit(mock));
    if(!confirm(action==='publish'?'Make this mock available to students?':'Stop new attempts on this mock?'))return;
    run(async()=>{
      await api('/mocks/'+mock.id,{action,revision:mock.revision});
      await refresh();
    });
  };
  window.scrollTo(0,0);
}
