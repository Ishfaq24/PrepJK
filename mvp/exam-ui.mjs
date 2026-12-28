export async function openExams(view,api,run,esc){
  const exams=await api('/exams');
  const refresh=()=>openExams(view,api,run,esc);
  const control=(action,text)=>`<button type="button" class="btn outline" data-exam-action="${action}">${text}</button>`;
  function edit(exam){
    view.innerHTML=`<section class="bank"><form class="card">
      <h1>${exam?'Edit exam':'New exam'}</h1>
      <label>Exam name<textarea name="examName" rows="1" maxlength="100" required>${esc(exam?.name??'')}</textarea></label>
      <h2>Syllabus</h2><p>Use the subject and topic names from the question bank. Enter one topic per line.</p>
      <div class="subjects"></div>
      <div class="actions">${control('add','Add subject')}<button type="submit" class="btn">Save exam</button>${control('cancel','Cancel')}</div>
    </form></section>`;
    const form=view.querySelector('form');
    const list=form.querySelector('.subjects');
    function add(subject){
      const row=document.createElement('div');
      row.className='spaced subject-editor';
      row.innerHTML=`<label>Subject<textarea name="subject" rows="1" required maxlength="100">${esc(subject?.name??'')}</textarea></label>
        <label>Topics<textarea name="topics" required rows="3">${esc(subject?.topics.join('\n')??'')}</textarea></label>
        ${control('remove','Remove subject')}`;
      row.querySelector('button').onclick=()=>row.remove();
      list.append(row);
    }
    if(exam)exam.subjects.forEach(add);
    else add();
    form.querySelector('[data-exam-action=add]').onclick=()=>add();
    form.querySelector('[data-exam-action=cancel]').onclick=()=>run(refresh);
    form.onsubmit=e=>{
      e.preventDefault();
      const subjects=Array.from(list.children,row=>({
        name:row.querySelector('[name=subject]').value,
        topics:row.querySelector('[name=topics]').value.split('\n').map(t=>t.trim()).filter(Boolean)
      }));
      run(async()=>{
        await api(exam?'/exams/'+exam.id:'/exams',{action:'save',revision:exam?.revision,
          name:form.elements.examName.value,subjects});
        await refresh();
      });
    };
    window.scrollTo(0,0);
  }
  view.innerHTML=`<section class="bank">
    <div class="section-head"><h1>Manage exams</h1>${control('new','New exam')}</div>
    <p>Each save creates a new syllabus version. Published mocks retain their original syllabus. To stop new attempts, unpublish the mock in Manage mocks.</p>
    ${exams.map(exam=>`<article class="card spaced" data-id="${exam.id}">
      <span class="tag">${exam.archived?'Archived':'Active'} · v${exam.revision}</span><h2>${esc(exam.name)}</h2>
      ${exam.subjects.map(s=>`<p><strong>${esc(s.name)}</strong> · ${esc(s.topics.join(', '))}</p>`).join('')}
      <div class="actions">${exam.archived?control('restore','Restore'):control('edit','Edit syllabus')+control('archive','Archive')}</div>
    </article>`).join('')||'<p class="notice">Create an exam to organise mocks by subject and topic.</p>'}
    <div class="actions"><button class="btn" data-do="mocks">Manage mocks</button></div></section>`;
  view.querySelector('.bank').onclick=e=>{
    const action=e.target.closest('[data-exam-action]')?.dataset.examAction;
    if(!action)return;
    if(action==='new')return edit();
    const exam=exams.find(x=>x.id===e.target.closest('article').dataset.id);
    if(action==='edit')return edit(exam);
    run(async()=>{
      await api('/exams/'+exam.id,{action,revision:exam.revision});
      await refresh();
    });
  };
}
