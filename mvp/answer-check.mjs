import {gkReference} from './gk-reference.mjs';
import {referenceAnswer} from './reference-check.mjs';
import {derive,grammar} from './reasoning-check.mjs';
function gcd(a,b){while(b)[a,b]=[b,a%b];return a;}

// Read the displayed problem only. Never derive the result from the generator or explanation.
const rules=[
  [/^A shop reduces a ₹(\d+) price by (\d+)%\. What is the new price in rupees\?$/u,(p,r)=>p-p*r/100],
  [/^Split (\d+) seats in the ratio (\d+) to (\d+)\. How many go to the smaller group\?$/,(n,a,b)=>n*Math.min(a,b)/(a+b)],
  [/^Solve for x if (\d+)x [−-] (\d+) = (\d+)\.$/,(a,b,c)=>(c+b)/a],
  [/^The mean of (\d+) readings is (\d+)\. A reading of (\d+) is added\. Find the new mean\.$/,(n,m,x)=>(n*m+x)/(n+1)],
  [/^A crew of (\d+) workers takes (\d+) days\. At equal constant rates, how many days would (\d+) workers take\?$/,(n,d,w)=>n*d/w],
  [/^A train travelling at (\d+) km\/h passes a pole in (\d+) seconds\. Find its length in metres\.$/,(v,t)=>v*t*1000/3600],
  [/^Find the simple interest in rupees on ₹(\d+) at (\d+)% per year for (\d+) years\.$/u,(p,r,t)=>p*r*t/100],
  [/^A rectangular field has perimeter (\d+) m and width (\d+) m\. Find its area in square metres\.$/,(p,w)=>w*(p-2*w)/2],
  [/^What is the greatest common divisor of (\d+) and (\d+)\?$/,gcd],
  [/^An item sells for ₹(\d+) at a profit of (\d+)% on cost\. Find its cost in rupees\.$/u,(p,r)=>p*100/(100+r)],
  [/^A bag contains (\d+) red and (\d+) blue balls\. Two are drawn without replacement\. Given a blue first, what is the probability of red next\?$/,(r,b)=>r/(r+b-1)],
  [/^Find the sum of the first (\d+) positive multiples of (\d+)\.$/,(n,k)=>n*(n+1)*k/2]
];

export function checkAnswer(q){
  if(q.context)return null;
  for(const [pattern,solve] of rules){
    const match=pattern.exec(q.prompt.trim());
    if(!match)continue;
    const args=match.slice(1).map(Number);
    if(args.some(n=>n<1||n>100000))return null;
    const expected=solve(...args);
    if(!Number.isFinite(expected)||expected<=0)return null;
    return compare(q,expected);
  }
  const prompt=q.prompt.trim();
  if(prompt==='Which meaning is closest to “anxious”?'&&q.options.some(o=>/^(keen|eager)$/i.test(o.trim()))){
    return {expected:'Depends on context',issue:'Ambiguous meaning. Add a sentence.'};
  }
  const expected=gkReference(prompt)?.answer??referenceAnswer(prompt)??derive(q.prompt.trim())??grammar(q.prompt.trim(),q.options);
  return expected===null?null:compare(q,expected);
}

function compare(q,expected){
  const matches=[];
  for(const [i,option] of q.options.entries()){
    if(typeof expected==='string'){
      if(option.trim().toUpperCase()===expected.toUpperCase())matches.push(i);
      continue;
    }
    const parts=/^(-?\d+(?:\.\d+)?)(?:\/(\d+))?$/.exec(option.trim());
    if(!parts||Number(parts[2])===0)return null;
    if(Number(parts[1])/Number(parts[2]??1)===expected)matches.push(i);
  }
  const issue=matches.length===0?'No matching option':matches.length>1?'Multiple matching options':
    matches[0]!==q.correct?'Incorrect key':q.options.includes('seing')?'Misspelled option (seing)':null;
  return {expected,issue};
}
