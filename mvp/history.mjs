// Each state update increments seq. Keep only completed results, scoped to this
// database and owner. Each request still checks membership, order and versions.
const caches=new WeakMap();
const limit=16*1024*1024;

export async function attemptHistory(db,owner){
  if(!caches.has(db))caches.set(db,{owners:new Map(),bytes:0});
  const cache=caches.get(db);
  const prior=cache.owners.get(owner)?.items;
  let rows;
  if(prior){
    const versions=Array.from(prior,([id,item])=>({id,seq:item.seq}));
    const known=db.dialect==='postgres'
      ? 'SELECT id,seq FROM jsonb_to_recordset(?::jsonb) AS known(id text,seq integer)'
      : "SELECT json_extract(value,'$.id'),json_extract(value,'$.seq') FROM json_each(?)";
    rows=await db.all(`SELECT id,seq,CASE WHEN (id,seq) IN (${known}) THEN NULL ELSE state END AS state
      FROM attempts WHERE owner=? ORDER BY started DESC`,JSON.stringify(versions),owner);
  }else{
    rows=await db.all('SELECT id,seq,state FROM attempts WHERE owner=? ORDER BY started DESC',owner);
  }

  // Keep the request's prior map intact even if another request evicts it.
  const items=new Map(),history=[];
  let bytes=0;
  for(const {id,seq,state} of rows){
    let item;
    if(state===null)item=prior.get(id);
    else{
      const a=JSON.parse(state);
      if(!a.result){
        history.push({id,a,count:a.snapshot.questions.length});
        continue;
      }
      const {submittedAt,deadline,competition,practice,startedAt,result}=a;
      const title=a.snapshot.title,count=a.snapshot.questions?.length??0;
      const mockKey=(!practice&&!competition&&a.snapshot.id)?JSON.stringify([a.snapshot.id,a.snapshot.revision??1]):null;
      item={seq,title,count,bytes:Buffer.byteLength(state),a:{mockKey,submittedAt,deadline,competition,practice,startedAt,result}};
    }
    history.push({id,a:item.a,title:item.title,count:item.count});
    if(bytes+item.bytes<=limit){
      items.set(id,item);
      bytes+=item.bytes;
    }
  }
  function evict(key){
    cache.bytes-=cache.owners.get(key).bytes;
    cache.owners.delete(key);
  }
  if(cache.owners.has(owner))evict(owner);
  while(cache.bytes+bytes>limit)evict(cache.owners.keys().next().value);
  if(items.size){
    cache.owners.set(owner,{items,bytes});
    cache.bytes+=bytes;
  }
  return history;
}
