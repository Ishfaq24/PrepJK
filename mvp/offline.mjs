const key=id=>'prepjk.pending.v1.'+id;
export function edits({seq,responses,review,index}){
  return {seq,responses,review,index};
}
export function outbox(storage){
  return {
    stage(a){
      try{storage().setItem(key(a.id),JSON.stringify(edits(a)));return true;}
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

// A dropped response may hide a successful save. Never overwrite a different version.
export async function synchronize(api,id,draft){
  const path='/attempts/'+id;
  try{return await api(path,draft,'PUT');}
  catch(error){
    if(error.status!==409)throw error;
    const remote=await api(path);
    if(remote.result||(
      remote.index===draft.index &&
      JSON.stringify(remote.responses)===JSON.stringify(draft.responses) &&
      JSON.stringify(remote.review)===JSON.stringify(draft.review)
    ))return remote;
    throw error;
  }
}
