const key=id=>'prepjk.pending.v1.'+id;
export function edits({seq,responses,review,index}){
  return {seq,responses,review,index};
}
// Count each question once, even if both its answer and flag changed.
// A reverted edit can still be pending while an earlier write is uncertain.
export function pendingQuestions(current,confirmed){
  const changed=new Set();
  const flags=new Set(current.review);
  for(const other of [confirmed,current.inFlight]){
    if(!other?.responses||!Array.isArray(other.review))continue;
    const previous=new Set(other.review);
    for(const id of [...Object.keys(current.responses),...Object.keys(other.responses),...flags,...previous]){
      if(other.responses[id]!==current.responses[id]||flags.has(id)!==previous.has(id))changed.add(id);
    }
  }
  return changed.size;
}

export function outbox(storage){
  return {
    stage(a,inFlight){
      try{storage().setItem(key(a.id),JSON.stringify({...edits(a),inFlight}));return true;}
      catch{return false;}
    },
    load(id){
      try{return JSON.parse(storage().getItem(key(id)));}
      catch{return null;}
    },
    clear(id){
      try{storage().removeItem(key(id));}catch{}
    }
  };
}

// Keep synchronous tab storage for immediate reloads and restricted browsers.
// Separate writer keys prevent one tab's acknowledgement erasing another's edits.
export async function recoveryQueue(owner,storage=()=>sessionStorage){
  if(!owner)throw Error('Missing draft account.');
  const prefix='prepjk.draft.'+owner+'.';
  const restored=new Map(),writers=new Map();
  let db;
  const range=parts=>IDBKeyRange.bound(parts,[...parts,[]]);
  function transact(mode,operation){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('drafts',mode);
      tx.onabort=()=>reject(tx.error);
      const request=operation(tx.objectStore('drafts'));
      tx.oncomplete=()=>resolve(request.result);
    });
  }
  try{
    db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('prepjk-recovery',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=request.onblocked=()=>reject(Error('Draft storage unavailable'));
    });
    db.onversionchange=()=>db.close();
    const rows=await transact('readonly',store=>store.getAll(range([owner])));
    for(const row of rows){
      if(!restored.has(row.id)||restored.get(row.id).time<row.time)restored.set(row.id,row);
    }
  }catch{db?.close();db=null;}
  function read(id){
    try{return JSON.parse(storage().getItem(prefix+id))||restored.get(id);}
    catch{return restored.get(id);}
  }
  return {
    load(id){
      const row=read(id);
      if(row)writers.set(id,row.writer);
      return row?.draft;
    },
    stage(a,inFlight,base){
      const id=a.id,writer=writers.get(id)??crypto.randomUUID();
      writers.set(id,writer);
      const row={id,writer,time:Date.now(),draft:{...edits(a),inFlight,base}};
      let tab=false;
      try{storage().setItem(prefix+id,JSON.stringify(row));tab=true;}catch{}
      if(!db)return Promise.resolve(tab?'tab':'memory');
      return transact('readwrite',store=>store.put(row,[owner,id,writer]))
        .then(()=>'device',()=>tab?'tab':'memory');
    },
    clear(id,closed=false){
      try{storage().removeItem(prefix+id);}catch{}
      restored.delete(id);
      const writer=writers.get(id);
      writers.delete(id);
      if(db&&(closed||writer))return transact('readwrite',store=>
        store.delete(closed?range([owner,id]):[owner,id,writer])).catch(()=>false);
    },
    async logout(){
      restored.clear();
      try{
        const tab=storage();
        for(let i=tab.length-1;i>=0;i--){
          const k=tab.key(i);
          if(k?.startsWith(prefix))tab.removeItem(k);
        }
      }catch{}
      if(db)await transact('readwrite',store=>store.delete(range([owner]))).catch(()=>false);
      db?.close();
    },
    close(){db?.close();}
  };
}

// Apply only fields edited here. The server revision still guards the final PUT.
export function mergeDraft(base,local,remote){
  if(!base?.responses||!Array.isArray(base.review)||base.seq!==local.seq)
    throw Error('Cannot identify the original revision. Retry or reload the server copy.');
  const responses={...remote.responses},review=new Set(remote.review),conflicts=[];
  remote.questions.forEach(({id},i)=>{
    const before=base.responses[id],mine=local.responses[id],theirs=remote.responses[id];
    if(mine!==before){
      if(theirs!==before&&theirs!==mine){
        const label=value=>value===undefined?'blank':'option '+(value+1);
        conflicts.push('Q'+(i+1)+': here '+label(mine)+', server '+label(theirs));
      }
      if(mine===undefined)delete responses[id];
      else responses[id]=mine;
    }
    if(local.review.includes(id)!==base.review.includes(id)){
      if(local.review.includes(id))review.add(id);
      else review.delete(id);
    }
  });
  return {changes:{seq:remote.seq,index:local.index,responses,review:[...review]},conflicts};
}

function matches(remote,draft){
  return remote.index===draft.index &&
    JSON.stringify(remote.responses)===JSON.stringify(draft.responses) &&
    JSON.stringify(remote.review)===JSON.stringify(draft.review);
}

// Resolve uncertain writes before sending a different snapshot at the same revision.
export async function synchronize(api,id,draft,inFlight=draft.inFlight,beforeWrite=()=>{}){
  const path='/attempts/'+id;
  function validate(remote){
    if(remote?.id!==id||!Number.isSafeInteger(remote.seq)||remote.seq<draft.seq)
      throw Error('Invalid save acknowledgement.');
    return remote;
  }
  let next=edits(draft);
  if(inFlight){
    const remote=validate(await api(path));
    if(remote.result||remote.waiting||matches(remote,draft))return remote;
    if(remote.seq!==draft.seq){
      if(inFlight.seq!==draft.seq||remote.seq!==draft.seq+1||!matches(remote,inFlight))
        throw Object.assign(Error('Answers changed in another tab.'),{status:409});
      next.seq=remote.seq;
    }
  }
  beforeWrite(next);
  try{
    const saved=validate(await api(path,next,'PUT'));
    if(saved.seq!==next.seq+1||(!saved.result&&!saved.waiting&&!matches(saved,next)))
      throw Error('Unconfirmed answer revision.');
    return saved;
  }catch(error){
    if(error.status!==409)throw error;
    const remote=validate(await api(path));
    if(remote.result||remote.waiting||matches(remote,draft))return remote;
    throw error;
  }
}

// Cumulative visible time by snapshot position, independent of answer revisions.
export function questionClock(clock=()=>performance.now()){
  let times=[],index=0,until=0,last=null;
  function pause(){
    if(last===null)return;
    times[index]+=Math.max(0,Math.floor(Math.min(clock(),until)-last));
    last=null;
  }
  function show(position,visible=true){
    pause();
    index=position;
    if(visible&&index>=0&&index<times.length)last=clock();
  }
  return {
    load(count,deadline,server=[],local=[]){
      last=null;
      until=deadline;
      times=Array.from({length:count},(_,i)=>Math.max(server?.[i]??0,
        Number.isSafeInteger(local?.[i])&&local[i]>=0?local[i]:0));
    },
    show,pause,
    snapshot(){
      if(last!==null)show(index);
      return times.slice();
    }
  };
}
