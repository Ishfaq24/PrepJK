import {formats,renderContext} from './formats.mjs';
export function openImport(view,api,run,refresh,esc){
  view.innerHTML=`<section class="bank">
    <button class="textbtn back" type="button">← Question bank</button>
    <div class="card">
      <span class="tag">Draft questions</span>
      <h1>Import CSV</h1>
      <p>Difficulty accepts easy, medium or hard. Blank entries are unrated. Use the header in the template. Enter four distinct options and the correct letter A–D. Include an explanation and source for every question.</p>
      <p><a download href="/question-template.csv">Download CSV template</a> · <a download href="/difficulty-template.csv">Template with difficulty</a> · <a download href="/advanced-template.csv">Advanced CSV template</a> · <a download href="/advanced-examples.csv">Six example questions</a></p><p class="muted">Examples are unverified practice drafts. Importing them requires the same review process.</p>
      <details><summary>Advanced formats and context</summary>
      <p>Use the format code below. Quote multiline context cells. Use one correct option letter per question.</p>
      ${Object.entries(formats).map(([code,[label,hint]])=>`<p><b>${code}</b> · ${hint||'Leave context empty.'}</p>`).join('')}</details>
      <label>Choose a UTF-8 CSV · up to 150 questions, 512 KiB
        <input type="file" accept=".csv,text/csv">
      </label>
      <p class="muted">Preview checks for repeated prompts, including archived questions. Fix all errors and choose the corrected file before importing.</p>
      <div class="actions"><button class="btn" id="preview" disabled>Preview questions</button></div>
    </div>
    <div id="report" class="spaced" aria-live="polite"></div>
  </section>`;
  const file=view.querySelector('input');
  const preview=view.querySelector('#preview');
  const report=view.querySelector('#report');
  view.querySelector('.back').onclick=()=>run(refresh);
  file.onchange=()=>{
    report.replaceChildren();
    preview.disabled=!file.files.length;
  };
  preview.onclick=()=>run(async()=>{
    report.replaceChildren();
    const selected=file.files[0];
    if(!selected || selected.size>524288)throw Error('Choose a CSV file up to 512 KiB.');
    const csv=await selected.text();
    const {rows,errors}=await api('/bank/csv',{action:'preview',csv});
    report.innerHTML=`<div class="card">
      <h2>${rows.length-errors} of ${rows.length} ready</h2>
      ${errors?`<p class="notice">${errors} invalid or duplicate. No drafts saved.</p>`:
        '<p>All questions will be saved as drafts for independent review.</p><div class="actions"><button class="btn">Import drafts</button></div>'}
      </div>${rows.map(({line,error,prompt,question:q})=>error?
        `<article class="notice"><strong>Line ${line} · ${esc(error)}</strong><p>${esc(prompt)}</p></article>`:
        `<article class="card spaced"><span class="tag">Line ${line} · Ready</span>
          <p class="muted">${esc(q.subject)} / ${esc(q.topic)} · ${q.difficulty||'unrated'}</p>
          ${renderContext(q)}<h3>${esc(q.prompt)}</h3>
          <ol type="A">${q.options.map((o,i)=>`<li>${esc(o)}${q.correct===i?' <strong>· Correct</strong>':''}</li>`).join('')}</ol>
          <p>${esc(q.explanation)}</p><p class="muted">Source · ${esc(q.source)}</p>
        </article>`).join('')}`;
    if(!errors)report.querySelector('button').onclick=()=>run(async()=>{
      const {imported}=await api('/bank/csv',{action:'import',csv});
      report.innerHTML=`<div class="card"><h2>${imported} draft${imported===1?'':'s'} saved</h2>
        <p>Open the question bank to check each draft and send it for review.</p>
        <div class="actions"><button class="btn">View question bank</button></div></div>`;
      report.querySelector('button').onclick=()=>run(refresh);
      file.value='';
      preview.disabled=true;
    });
  });
  window.scrollTo(0,0);
}
