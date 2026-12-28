export const formats={
  single:['Standard multiple choice',''],
  statements:['Statements','Enter 2–6 statements, one per line. Use answer combinations such as “1 and 3 only”.'],
  assertion_reason:['Assertion and reason','Enter the assertion on line 1 and the reason on line 2.'],
  matching:['Match the columns','Enter 2–6 rows using List I | List II. Arrange List II in the order students should see it. Use options such as “1–B, 2–A”.'],
  chronology:['Chronology','Enter 3–8 events in the order students should see them, one per line. Use sequences such as “2, 3, 1” as options.'],
  passage:['Passage','Enter the reading passage. Blank lines separate paragraphs.'],
  correct_incorrect:['Correct or incorrect','Enter 2–6 statements, one per line. Specify in the question whether to identify correct or incorrect statements.']
};

function check(ok,message){
  if(!ok)throw Object.assign(new Error(message),{status:400});
}
export function validateFormat(q){
  const format=q.format??'single';
  check(typeof format==='string'&&Object.hasOwn(formats,format),'Unknown question format.');
  check(q.responseType===undefined||q.responseType==='single','Only one answer is supported.');
  const raw=q.context??'';
  check(typeof raw==='string'&&raw.length<=8000,'Use up to 8,000 characters of context.');
  const context=raw.replace(/\r\n?/g,'\n').trim();
  if(format==='single'){
    check(!context,'Select a format for the supplied context.');
    return {};
  }
  check(context,'Add the supporting text for this question.');
  if(format!=='passage'){
    const lines=context.split('\n').map(s=>s.trim());
    const [min,max]=format==='assertion_reason'?[2,2]:format==='chronology'?[3,8]:[2,6];
    check(lines.every(Boolean)&&lines.length>=min&&lines.length<=max,formats[format][1]);
    const distinct=values=>new Set(values.map(v=>v.toLowerCase())).size===values.length;
    check(distinct(lines),'Use distinct lines of supporting text.');
    if(format==='matching'){
      const pairs=lines.map(line=>line.split('|').map(v=>v.trim()));
      check(pairs.every(parts=>parts.length===2&&parts.every(Boolean)),formats.matching[1]);
      check([0,1].every(i=>distinct(pairs.map(row=>row[i]))),'Use distinct entries in each matching column.');
    }
  }
  return {format,context,responseType:'single'};
}

export function renderContext(q){
  if(!q.context||!Object.hasOwn(formats,q.format))return '';
  const safe=q.context.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const lines=safe.split('\n').map(s=>s.trim());
  let content;
  if(q.format==='passage')content=`<p>${safe}</p>`;
  else if(q.format==='assertion_reason')content=`<p><b>Assertion (A)</b> ${lines[0]}</p><p><b>Reason (R)</b> ${lines[1]??""}</p>`;
  else if(q.format==='matching'){
    content=`<table><thead><tr><th scope="col">List I</th><th scope="col">List II</th></tr></thead><tbody>${lines.map((line,i)=>{
      const [left,right=""]=line.split('|');
      return `<tr><td>${i+1}. ${left}</td><td>${'ABCDEF'[i]}. ${right}</td></tr>`;
    }).join('')}</tbody></table>`;
  }else content=`<ol>${lines.map(line=>`<li>${line}</li>`).join('')}</ol>`;
  return `<div class="question-context"><strong>${formats[q.format][0]}</strong>${content}</div>`;
}
