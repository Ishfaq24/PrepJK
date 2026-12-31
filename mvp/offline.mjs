const key=id=>'prepjk.pending.v1.'+id;
export function edits({seq,responses,review,index}){
  return {seq,responses,review,index};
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
