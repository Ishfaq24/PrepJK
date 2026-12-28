export function chartRows(points,esc){
  const min=Math.min(0,...points.map(p=>p.value));
  const range=100-min;
  const baseline=10000/range;
  return points.map((p,i)=>{
    const height=Math.abs(p.value)*100/range;
    const top=p.value>=0?baseline-height:baseline;
    return `<button type="button" data-point="${i}" aria-label="${esc(p.label).replaceAll('"','&quot;')} ${p.value}%" aria-pressed="${i===points.length-1}">
      <b>${p.value}%</b>
      <svg viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true">
        <rect width="24" height="100" rx="3" class="track"/>
        <rect width="24" y="${top}" height="${height}" rx="2" class="${p.value<0?'loss':'gain'}"/>
        <path d="M0 ${baseline}H24" stroke="currentColor" stroke-width="1"/>
      </svg><small>${i+1}</small></button>`;
  }).join('');
}
export function mountChart(host,series,esc){
  if(!host||!series.some(s=>s.points.length))return;
  host.innerHTML=`<div class="card plot"><div class="plot-heading"><h2></h2><select aria-label="Chart series"></select></div>
    <div class="bars"></div><p aria-live="polite"></p></div>`;
  const menu=host.querySelector('select'),bars=host.querySelector('.bars');
  const available=series.filter(s=>s.points.length);
  menu.innerHTML=available.map((s,i)=>`<option value="${i}">${esc(s.name)}</option>`).join('');
  function draw(){
    const {points,title}=available[Number(menu.value)];
    host.querySelector('h2').textContent=title;
    bars.innerHTML=chartRows(points,esc);
    function select(b){
      const p=points[Number(b.dataset.point)];
      bars.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
      host.querySelector('p').textContent=p.label+' · '+p.value+'%';
    }
    for(const b of bars.querySelectorAll('button'))b.onfocus=b.onclick=()=>select(b);
    select(bars.lastElementChild);
    bars.scrollLeft=bars.scrollWidth;
  }
  menu.onchange=draw;
  draw();
}
