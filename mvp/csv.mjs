import {randomUUID} from 'node:crypto';

const header='subject,topic,prompt,option_a,option_b,option_c,option_d,correct,explanation,source';
const key=text=>text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}

export function parseCSV(csv){
  check(typeof csv==='string'&&Buffer.byteLength(csv)<=524288,'Choose a UTF-8 CSV up to 512 KiB.');
  check(!csv.includes('\0')&&!csv.includes('\uFFFD'),'Save the file as UTF-8 without invalid characters.');
  const text=csv.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const records=[];
  let fields=[],value='',quoted=false,closed=false,line=1,start=1;
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(quoted){
      if(c==='"'){
        if(text[i+1]==='"'){value+='"';i++;}
        else {quoted=false;closed=true;}
      }else{
        if(c==='\n')line++;
        value+=c;
      }
    }else if(c===','||c==='\n'){
      fields.push(value.trim());
      value='';closed=false;
      if(c==='\n'){
        if(fields.length>1||fields[0])records.push({line:start,fields});
        fields=[];start=++line;
        check(records.length<=151,'Import at most 150 questions at a time.');
      }
    }else if(c==='"'&&!value&&!closed)quoted=true;
    else{
      check(!closed&&c!=='"', 'Unexpected quote or text on line '+line+'.');
      value+=c;
    }
  }
  check(!quoted,'Unclosed quote starting in the record on line '+start+'.');
  const first=records.shift();
  const columns=first?.fields.length;
  const names=first?.fields.join(',').toLowerCase();
  check((columns===10&&names===header)||(columns===12&&names===header+',format,context')||(columns===13&&names===header+',format,context,difficulty')||(columns===11&&names===header+',difficulty'),'Use the template column names in their original order.');
  check(records.length,'Add at least one question below the header.');
  return records.map(row=>({...row,columns}));
}

const latest=`SELECT state FROM question_versions q WHERE revision=(
  SELECT MAX(revision) FROM question_versions WHERE id=q.id)`;
function preview(records,stored,validate){
  const identity=q=>JSON.stringify([key(q.prompt),key(q.context??'')]);
  const existing=new Set(stored.map(row=>identity(JSON.parse(row.state).question)));
  const seen=new Map();
  const rows=records.map(({line,fields,columns})=>{
    const [subject,topic,prompt,a,b,c,d,answer,explanation,source,format,context]=fields;
    try{
      check(fields.length===columns,'Expected '+columns+' columns, found '+fields.length+'.');
      check(/^[a-d]$/i.test(answer),'Correct answer must be A, B, C or D.');
      const difficulty=[11,13].includes(columns)?fields.at(-1).toLowerCase():undefined;
      const question=validate({subject,topic,prompt,difficulty:difficulty||undefined,format:columns===11?'single':format||'single',context,options:[a,b,c,d],
        correct:'ABCD'.indexOf(answer.toUpperCase()),explanation,source});
      const normalized=identity(question);
      check(!existing.has(normalized),'Already in the question bank.');
      check(!seen.has(normalized),'Repeats line '+seen.get(normalized)+'.');
      seen.set(normalized,line);
      return {line,question};
    }catch(error){
      if(error.status!==400)throw error;
      return {line,prompt:prompt??'',error:error.message};
    }
  });
  return {rows,errors:rows.filter(row=>row.error).length};
}

export async function importCSV(db,user,body,now,validate){
  check(user.role==='admin'||user.role==='author','Author access required.',403);
  check(['preview','import'].includes(body.action),'Choose preview or import.');
  const records=parseCSV(body.csv);
  if(body.action==='preview')return preview(records,await db.all(latest),validate);

  // Recheck inside the write lock so two imports cannot add the same prompt.
  return db.writeBank(latest,stored=>{
    const report=preview(records,stored,validate);
    check(!report.errors,'The file has errors or duplicates. Preview it again. No questions were added.',409);
    return report.rows.map(({question})=>{
      const item={id:randomUUID(),revision:1,status:'draft',author:user.id,question};
      return [item.id,1,user.id,now,'import',JSON.stringify(item)];
    });
  });
}
