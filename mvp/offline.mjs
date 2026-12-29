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

// A dropped response may hide a successful save. Never overwrite a different version.
export async function synchronize(api,id,draft,inFlight=draft.inFlight){
  const path='/attempts/'+id;
  try{return await api(path,edits(draft),'PUT');}
  catch(error){
    if(error.status!==409)throw error;
    const remote=await api(path);
    if(remote.result||remote.waiting||matches(remote,draft))return remote;
    // Only advance past the exact outstanding write from this tab.
    if(inFlight&&inFlight.seq===draft.seq&&remote.seq===draft.seq+1&&matches(remote,inFlight))
      return api(path,{...edits(draft),seq:remote.seq},'PUT');
    throw error;
  }
}
