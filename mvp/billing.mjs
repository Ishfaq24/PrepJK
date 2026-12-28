import {quote,manage,totals} from './commerce.mjs';
import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';

function check(ok,status,message){
  if(!ok)throw Object.assign(Error(message),{status});
}
const duration=30*86400000;
export function testGateway(env,request=fetch){
  const {RAZORPAY_KEY_ID:key,RAZORPAY_KEY_SECRET:secret,RAZORPAY_WEBHOOK_SECRET:hook}=env;
  if(!key&&!secret&&!hook)return null;
  check(/^rzp_test_[a-zA-Z0-9]+$/.test(key)&&secret&&hook,500,'Set all three Razorpay test credentials. Live keys are disabled.');
  return {
    verify(raw,signature){
      const expected=createHmac('sha256',hook).update(raw).digest();
      return /^[a-f0-9]{64}$/.test(signature)&&timingSafeEqual(expected,Buffer.from(signature,'hex'));
    },
    async call(path,body){
      try{
        const res=await request('https://api.razorpay.com/v1/'+path,{
          method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
          headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},
          body:body?JSON.stringify(body):undefined
        });
        if(res.ok)return await res.json();
      }catch{}
      check(false,502,'Test gateway unavailable. Check the transaction before retrying.');
    }
  };
}

export async function passes(db,owner,now){
  const rows=await db.all("SELECT scope FROM billing WHERE owner=? AND status='paid' AND expires>? AND NOT EXISTS (SELECT 1 FROM pass_holds WHERE bill=billing.id)",owner,now);
  return new Set(rows.map(r=>r.scope));
}

async function reconcile(db,gateway,row,now){
  if(!['pending','paid','refunded'].includes(row.status))return;
  const link=await gateway.call('payment_links/'+row.link);
  check(link.id===row.link&&link.reference_id===row.id&&link.amount===row.amount&&link.currency==='INR',409,'Payment link mismatch.');
  if(['cancelled','expired'].includes(link.status)){
    await db.run("UPDATE billing SET status=? WHERE id=? AND status='pending'",link.status,row.id);
    return;
  }
  if(link.status!=='paid')return;
  const payment=row.payment||link.payments?.find(p=>p.status==='captured'||p.status==='refunded')?.payment_id||link.payments?.[0]?.payment_id;
  check(/^pay_[a-zA-Z0-9]+$/.test(payment),409,'Waiting for the captured payment.');
  const p=await gateway.call('payments/'+payment);
  check(p.id===payment&&p.amount===row.amount&&p.currency==='INR',409,'Payment mismatch.');
  if(p.status==='refunded'||p.amount_refunded>0){
    const refund=p.status==='refunded'?row.amount:p.amount_refunded;
    check(Number.isInteger(refund)&&refund>0&&refund<=row.amount,409,'Invalid refund total.');
    await db.batch([
      ["UPDATE billing SET status='refunded',payment=? WHERE id=? AND status IN ('pending','paid','refunded')",payment,row.id],
      ['INSERT INTO refund_totals VALUES (?,?) ON CONFLICT(bill) DO UPDATE SET amount=excluded.amount WHERE excluded.amount>refund_totals.amount',row.id,refund]
    ],true);
    return;
  }
  check(link.amount_paid===row.amount&&p.status==='captured'&&p.captured===true&&p.amount_refunded===0,409,'Payment is not fully captured.');
  await db.run("UPDATE billing SET status='paid',payment=?,paid=?,expires=? WHERE id=? AND status='pending'",payment,now,now+duration,row.id);
}

export async function webhook(db,gateway,raw,signature,now){
  check(gateway&&gateway.verify(raw,signature),403,'Invalid webhook signature.');
  let event;
  try{event=JSON.parse(raw);}catch{check(false,400,'Invalid event.');}
  const link=event?.payload?.payment_link?.entity?.id;
  const payment=event?.payload?.refund?.entity?.payment_id||event?.payload?.payment?.entity?.id;
  const row=link?await db.one('SELECT * FROM billing WHERE link=?',link):
    payment?await db.one('SELECT * FROM billing WHERE payment=?',payment):null;
  if(row)await reconcile(db,gateway,row,now);
  return {received:true};
}

export async function billing(db,user,method,body,now,gateway){
  const admin=user.role==='admin';
  check(admin||user.role==='student',403,'Student or admin access required.');
  if(method==='GET'){
    const rows=await db.all(`SELECT b.id,b.scope,b.label,b.amount,b.status,b.created,b.paid,b.expires,b.payment,b.url,
      d.code,d.saving,r.amount AS refund,h.bill AS held${admin?',u.email':''}
      FROM billing b LEFT JOIN discounts d ON d.bill=b.id LEFT JOIN pass_holds h ON h.bill=b.id
      LEFT JOIN refund_totals r ON r.bill=b.id ${admin?'JOIN users u ON u.id=b.owner':'WHERE b.owner=?'}
      ORDER BY b.created DESC`,...(admin?[]:[user.id]));
    const orders=rows.map(({held,...o})=>({...o,access:o.status!=='paid'?null:Number(o.expires)<=now?'expired':held?'paused':'active'}));
    const coupons=admin?await db.all('SELECT code,plan,percent_off,expires,disabled FROM coupons ORDER BY expires DESC'):undefined;
    const exams=await db.all('SELECT id,state FROM exam_versions e WHERE revision=(SELECT MAX(revision) FROM exam_versions WHERE id=e.id)');
    return {admin,now,coupons,summary:admin?totals(orders):undefined,enabled:!!gateway,orders:orders.map(o=>({...o,url:!admin&&o.status==='pending'?o.url:undefined})),
      exams:exams.map(r=>JSON.parse(r.state)).filter(e=>!e.archived).map(e=>({id:e.id,name:e.name}))};
  }
  if(method==='POST'&&['coupon','disable','pause','restore'].includes(body.action))return manage(db,user,body,now);
  if(method==='POST'&&body.action==='quote'){
    check(!admin&&['exam','premium'].includes(body.scope),400,'Select a plan.');
    return quote(db,body.scope,body.code,now);
  }
  check(method==='POST'&&gateway,409,'Test checkout is disabled.');
  if(body.action==='create'){
    check(!admin,403,'Students only.');
    const scope=body.scope;
    check(typeof scope==='string',400,'Choose a pass.');
    const all=scope==='premium';
    let label='Premium';
    if(!all){
      const row=await db.one('SELECT state FROM exam_versions WHERE id=? ORDER BY revision DESC LIMIT 1',scope);
      const exam=row&&JSON.parse(row.state);
      check(exam&&!exam.archived,400,'Choose an active exam.');
      label=exam.name;
    }
    await db.run("UPDATE billing SET status='failed' WHERE owner=? AND status='creating' AND created<?",user.id,now-120000);
    check(!await db.one("SELECT id FROM billing WHERE owner=? AND status='paid' AND expires>? AND (scope=? OR scope='premium')",user.id,now,scope),409,'This pass is active or suspended.');
    const {amount,base,coupon}=await quote(db,scope,body.code,now);
    check(body.expected===undefined||body.expected===amount,409,'Price changed. Check the price again.');
    const id=randomUUID();
    const statements=[["INSERT INTO billing(id,owner,scope,label,amount,created,status) VALUES (?,?,?,?,?,?,'creating') ON CONFLICT DO NOTHING",id,user.id,scope,label,amount,now]];
    if(coupon)statements.push(['INSERT INTO discounts VALUES (?,?,?)',id,coupon,base-amount]);
    try{await db.batch(statements,true);}
    catch(error){
      if(error.status===409)check(false,409,'A checkout is already open. Refresh transactions.');
      throw error;
    }
    try{
      const link=await gateway.call('payment_links',{amount,currency:'INR',reference_id:id,description:'PrepJK sandbox pass',accept_partial:false,expire_by:Math.floor(now/1000)+3600});
      check(/^plink_[a-zA-Z0-9]+$/.test(link.id)&&link.reference_id===id&&/^https:\/\/(?:[a-z0-9-]+\.)*(?:rzp\.io|razorpay\.com|rzp\.to)\/[a-zA-Z0-9_/-]+$/.test(link.short_url),502,'Invalid checkout link.');
      await db.run("UPDATE billing SET status='pending',link=?,url=? WHERE id=?",link.id,link.short_url,id);
    }catch(error){
      await db.run("UPDATE billing SET status='failed' WHERE id=? AND status='creating'",id);
      throw error;
    }
    return {id};
  }
  check(typeof body.id==='string'&&['sync','cancel'].includes(body.action),400,'Select a transaction.');
  const row=await db.one('SELECT * FROM billing WHERE id=?',body.id);
  check(row&&(admin||row.owner===user.id),404,'Transaction unavailable.');
  if(body.action==='cancel'){
    check(row.status==='pending',409,'Only pending links can be cancelled.');
    await gateway.call('payment_links/'+row.link+'/cancel',{});
  }
  await reconcile(db,gateway,row,now);
  return {id:row.id};
}
