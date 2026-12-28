import test from 'node:test';
import assert from 'node:assert/strict';
import {chartRows} from '../mvp/chart.mjs';
import {handler} from '../mvp/server.mjs';

test('signed chart scales bars around zero and escapes labels',()=>{
  const html=chartRows([-100,0,100].map(value=>({value,label:'"bad<'})),s=>s.replaceAll('<','&lt;'));
  assert.match(html,/y="50" height="50" rx="2" class="loss"/);
  assert.match(html,/y="0" height="50" rx="2" class="gain"/);
  assert.match(html,/&quot;bad&lt;/);
  assert.equal(html.match(/aria-pressed="true"/g).length,1);
});
test('theme follows system, persists explicit preference and works with storage disabled',async t=>{
  const toggle={setAttribute(){}};
  const data=new Map();
  globalThis.document={querySelector:()=>toggle,documentElement:{dataset:{}}};
  globalThis.matchMedia=()=>({matches:true});
  globalThis.localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  t.after(()=>{delete globalThis.document;delete globalThis.matchMedia;delete globalThis.localStorage;});
  await import('../mvp/theme.mjs');
  assert.equal(document.documentElement.dataset.theme,'dark');
  toggle.onclick();
  await import('../mvp/theme.mjs?saved');
  assert.equal(document.documentElement.dataset.theme,'light');
  delete globalThis.localStorage;
  await import('../mvp/theme.mjs?blocked');
  toggle.onclick();
  assert.equal(document.documentElement.dataset.theme,'light');
});
test('server serves dashboard styles, theme and chart modules',async()=>{
  for(const url of ['/design.css','/chart.mjs','/theme.mjs']){
    let type;
    await handler(null)({url,method:'GET',headers:{}},{
      setHeader(k,v){if(k==='Content-Type')type=v;},
      end(data){assert.ok(data.length>100);},
      writeHead(){assert.fail('Missing asset '+url);}
    });
    assert.match(type,url.endsWith('css')?/text\/css/:/javascript/);
  }
});
