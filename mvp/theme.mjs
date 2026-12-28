const toggle=document.querySelector('#theme');
let dark=matchMedia('(prefers-color-scheme: dark)').matches;
try{
  const saved=localStorage.getItem('prepjk.theme');
  if(saved)dark=saved==='dark';
}catch{}
function paint(){
  document.documentElement.dataset.theme=dark?'dark':'light';
  toggle.textContent=dark?'☀ Light':'☾ Dark';
  toggle.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
}
toggle.onclick=()=>{
  dark=!dark;
  paint();
  try{localStorage.setItem('prepjk.theme',dark?'dark':'light');}catch{}
};
paint();
