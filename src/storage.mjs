import {restore} from './engine.mjs';

// Keep the original key so existing browsers can migrate in place.
const key='prepjk.attempt.v1';
const unavailable='Local saving is unavailable. Refreshing may lose your changes.';

export function attemptStore(getStorage) {
  function save(attempt) {
    try {
      getStorage().setItem(key,JSON.stringify(attempt));
      return null;
    } catch { return unavailable; }
  }
  function load(tests) {
    try {
      const raw=getStorage().getItem(key);
      if (raw===null) return {attempt:null,error:null};
      const attempt=restore(raw,tests);
      if (!attempt) return {attempt:null,error:'Cannot read the saved attempt. Starting another test will replace it.'};
      const error=JSON.parse(raw).version===1 ? save(attempt) : null;
      return {attempt,error};
    } catch { return {attempt:null,error:unavailable}; }
  }
  return {load,save};
}
