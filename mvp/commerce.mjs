function requireValue(ok,message,status=400){
  if(!ok)throw Object.assign(Error(message),{status});
}
const clean=value=>typeof value==='string'?value.trim().toUpperCase():'';
export async function quote(db,scope,code,now){
  const base=scope==='premium'?19900:9900;
  const coupon=clean(code);
  if(!coupon)return {base,amount:base,coupon:null};
  const row=await db.one('SELECT * FROM coupons WHERE code=? AND disabled=0 AND expires>?',coupon,now);
  requireValue(row&&(row.plan==='all'||row.plan===(scope==='premium'?'premium':'exam')),'Code is invalid, expired or unavailable for this plan.');
  return {base,coupon,amount:Math.round(base*(100-row.percent_off)/100)};
}

export async function manage(db,user,body,now){
  requireValue(user.role==='admin','Admin access required.',403);
  const {action,plan,days,percent,id}=body;
  if(action==='coupon'){
    const code=clean(body.code);
    requireValue(/^[A-Z0-9_-]{3,24}$/.test(code)&&['all','exam','premium'].includes(plan)&&Number.isInteger(days)&&days>=1&&days<=365&&Number.isInteger(percent)&&percent>=1&&percent<=90,'Choose a valid code, plan, discount and duration.');
    requireValue(await db.run('INSERT INTO coupons VALUES (?,?,?,?,0,?) ON CONFLICT(code) DO NOTHING',code,plan,percent,now+days*86400000,user.id),'Code already exists.',409);
  }else if(action==='disable'){
    requireValue(await db.run('UPDATE coupons SET disabled=1 WHERE code=? AND disabled=0',clean(body.id)),'Code unavailable.',409);
  }else{
    requireValue(typeof id==='string','Choose a pass.');
    const active="SELECT id FROM billing WHERE id=? AND status='paid' AND expires>?";
    const changed=action==='pause'
      ?await db.run("INSERT INTO pass_holds SELECT id,?,? FROM billing WHERE id=? AND status='paid' AND expires>? ON CONFLICT(bill) DO NOTHING",user.id,now,id,now)
      :await db.run('DELETE FROM pass_holds WHERE bill IN ('+active+')',id,now);
    requireValue(changed,'Pass changed or expired. Refresh transactions.',409);
  }
  return {ok:true};
}

export function totals(orders){
  const result={gross:0,discount:0,refunded:0,unknown:0,active:0,paused:0,expired:0,pending:0,captures:0,plans:{premium:0,exam:0}};
  for(const o of orders){
    if(['pending','creating'].includes(o.status))result.pending++;
    if(!['paid','refunded'].includes(o.status))continue;
    result.gross+=o.amount;
    result.captures++;
    result.discount+=o.saving||0;
    result.plans[o.scope==='premium'?'premium':'exam']++;
    if(o.status==='refunded'){
      if(o.refund==null)result.unknown++;
      else result.refunded+=o.refund;
    }else result[o.access]++;
  }
  result.net=result.unknown?null:result.gross-result.refunded;
  return result;
}
