import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRows} from '../audit/restore-ci.mjs';

const db=rows=>({query:async()=>({rows})});
test('restore comparison rejects changed answers at identical counts without printing data',async()=>{
 const source=db([{state:'private-answer',seq:3}]);
 await compareRows(source,source,['attempts']);
 await assert.rejects(compareRows(source,db([{state:'other',seq:3}]),['attempts']),{message:'Restore mismatch in attempts'});
 await assert.rejects(compareRows(db([]),db([]),['users']),/Missing fixtures/);
});
test('restore comparison requires session and recovery credentials to be absent',async()=>{
 const source=db([{token:'private'}]);
 for(const name of ['sessions','recovery']){
   await compareRows(source,db([]),[name]);
   await assert.rejects(compareRows(source,source,[name]),/Restore mismatch/);
 }
});
