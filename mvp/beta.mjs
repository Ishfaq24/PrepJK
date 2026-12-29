const day=86400000;
const indiaDay=time=>Math.floor((Number(time)+19800000)/day);
const issues=['none','content','accessibility','connectivity','crash','other'];
const interests=['unsure','yes','no'];
function requireValue(ok,status,message){
  if(!ok)throw Object.assign(Error(message),{status});
}

export async function beta(db,user,method,body,now){
  if(user.role==='admin'&&method==='GET'){
    const score=db.dialect==='postgres'?"a.state::jsonb->>'submittedAt'":"json_extract(a.state,'$.submittedAt')";
    const reason=db.dialect==='postgres'?"a.state::jsonb->>'finishReason'":"json_extract(a.state,'$.finishReason')";
    const outcomes={manual:0,expired:0,unknown:0};
    const rows=await db.all(`SELECT b.owner,b.joined,b.interest,b.issue,a.started,${score} AS submitted,${reason} AS reason
      FROM beta_members b JOIN users u ON b.owner=u.id
      LEFT JOIN attempts a ON a.owner=b.owner AND a.started>=b.joined
      WHERE u.role='student'`);
    const members=new Map();
    let started=0,completed=0;
    for(const row of rows){
      if(!members.has(row.owner))members.set(row.owner,{...row,active:false,returned:false});
      if(row.started==null)continue;
      const member=members.get(row.owner);
      member.active=true;
      if(indiaDay(row.started)-indiaDay(row.joined)===7)member.returned=true;
      started++;
      if(row.submitted!=null){
        completed++;
        const key=['manual','expired'].includes(row.reason)?row.reason:'unknown';
        outcomes[key]++;
      }
    }
    const people=[...members.values()];
    const eligible=people.filter(p=>indiaDay(now)-indiaDay(p.joined)>7);
    const tally=(keys,key)=>Object.fromEntries(keys.map(k=>[k,people.filter(p=>p[key]===k).length]));
    return {members:people.length,activated:people.filter(p=>p.active).length,started,completed,outcomes,
      eligible:eligible.length,returned:eligible.filter(p=>p.returned).length,
      interests:tally([...interests,'unanswered'],'interest'),issues:tally([...issues,'unanswered'],'issue')};
  }
  requireValue(user.role==='student',403,'Student access required.');
  if(method==='DELETE'){
    await db.run('DELETE FROM beta_members WHERE owner=?',user.id);
    return {joined:null};
  }
  if(method==='POST'){
    requireValue(body.consent===true,400,'Choose whether to participate.');
    await db.run("INSERT INTO beta_members(owner,joined,interest,issue) VALUES (?,?,'unanswered','unanswered') ON CONFLICT(owner) DO NOTHING",user.id,now);
  }else if(method==='PUT'){
    requireValue(interests.includes(body.interest)&&issues.includes(body.issue),400,'Choose valid feedback options.');
    const changed=await db.run('UPDATE beta_members SET interest=?,issue=? WHERE owner=?',body.interest,body.issue,user.id);
    requireValue(changed,409,'Join the beta before sending feedback.');
  }else requireValue(method==='GET',405,'Unsupported action.');
  const row=await db.one('SELECT joined,interest,issue FROM beta_members WHERE owner=?',user.id);
  return row?{...row,joined:Number(row.joined)}:{joined:null};
}
