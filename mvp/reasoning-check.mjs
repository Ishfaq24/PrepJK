const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

function series(a,b,c,d,e){
  const delta=c-2*b+a;
  if(d-2*c+b!==delta||e-2*d+c!==delta)return null;
  return 2*e-d+delta;
}

function recurrence(a,b,c,d,e){
  const factor=(c-b)/(b-a);
  const next=x=>factor*(x-a)+b;
  return next(c)===d&&next(d)===e?next(e):null;
}

function angle(h,m){
  if(h>12||m>=60)return null;
  const gap=Math.abs(30*h-5.5*m);
  return Math.min(gap,360-gap);
}

const numeric=[
  [/^Continue the constant second-difference series (\d+), (\d+), (\d+), (\d+), (\d+)\.$/,series],
  [/^The same multiplier and increment apply at each step\. Continue (\d+), (\d+), (\d+), (\d+), (\d+)\.$/,recurrence],
  [/^Zoya ranks (\d+) from the front and (\d+) from the back\. How many people are in line\?$/,(a,b)=>a+b-1],
  [/^In a line of (\d+), Sam is number (\d+) from the left and Ali is number (\d+) from the right\. How many stand between them\?$/,(n,a,b)=>Math.abs(n+1-b-a)-1],
  [/^Walk (\d+) m north, (\d+) m east and (\d+) m south\. How far in metres are you from the start in a straight line\?$/,(n,e,s)=>Math.sqrt((n-s)**2+e**2)],
  [/^At (\d+):(\d\d), what is the smaller angle between the clock hands in degrees\?$/,angle],
  [/^What is the smaller angle in degrees between the hands at (\d+):(\d\d)\?$/,angle],
  [/^Of (\d+) students, (\d+) play cricket, (\d+) play football and (\d+) play neither\. How many play both\?$/,(n,c,f,x)=>c+f+x-n],
  [/^A cube painted on all faces is cut into (\d+) identical small cubes in a regular grid\. How many have exactly two painted faces\?$/,n=>{
    const side=Math.round(Math.cbrt(n));
    return side**3===n?12*(side-2):null;
  }],
  [/^Define x ★ y as x² − y\. Evaluate \((\d+) ★ (\d+)\) ★ (\d+)\.$/,(a,b,c)=>(a**2-b)**2-c],
  [/^How many KiB are in (\d+) MiB\?$/,n=>n*1024],
  [/^Cells A1 through A3 contain (\d+), (\d+) and (\d+) respectively\. What does =A1\+A2\*A3 return\?$/,(a,b,c)=>a+b*c],
  [/^Calculate the decimal result of bitwise AND between (\d+) and (\d+)\.$/,(a,b)=>a&b],
  [/^A counter starts at (\d+)\. A loop adds (\d+) on each of (\d+) iterations\. What is its final value\?$/,(a,b,c)=>a+b*c],
];

const text=[
  [/^Convert binary ([01]{1,32}) to decimal\.$/,bits=>Number.parseInt(bits,2)],
  [/^Today is (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\. What day will it be in (\d{1,6}) days\?$/,(day,n)=>days[(days.indexOf(day)+Number(n))%7]],
  [/^Shift each letter forward (\d{1,4}) places, wrapping after Z\. How is ([A-Z]+) written\?$/,(n,word)=>
    Array.from(word,c=>String.fromCharCode(65+(c.charCodeAt(0)-65+Number(n))%26)).join('')],
  [/^With A = 1 through Z = 26, what is the sum for ([A-Z]+)\?$/,word=>Array.from(word).reduce((s,c)=>s+c.charCodeAt(0)-64,0)],
  [/^Write decimal (\d{1,9}) in hexadecimal\.$/,n=>Number(n).toString(16).toUpperCase()]
];

export function derive(prompt){
  for(const [pattern,solve] of text){
    const match=pattern.exec(prompt);
    if(match)return solve(...match.slice(1));
  }
  for(const [pattern,solve] of numeric){
    const match=pattern.exec(prompt);
    if(!match)continue;
    const args=match.slice(1).map(Number);
    if(args.some(n=>n>100000))return null;
    const result=solve(...args);
    return Number.isSafeInteger(result)&&result>=0?result:null;
  }
  return null;
}

// Each row lists base, past, participle, third-person singular and gerund.
// Only check a single known verb paradigm. Mixed verb choices need an editor.
const verbs=[
  'write wrote written writes writing','take took taken takes taking',
  'eat ate eaten eats eating','see saw seen sees seeing',
  'buy bought bought buys buying','draw drew drawn draws drawing',
  'grow grew grown grows growing','sell sold sold sells selling',
  'make made made makes making','choose chose chosen chooses choosing'
].map(row=>row.split(' '));
const sentences=[
  [/^Yesterday Mira ___ three [a-z]+\.$/,1],
  [/^They have already ___ the [a-z]+\.$/,2],
  [/^Use the simple present\. Each of the students ___ [a-z]+ every week as part of the current routine\.$/,3],
  [/^Can you ___ these [a-z]+ tomorrow\?$/,0],
  [/^The children enjoy ___ [a-z]+\.$/,4],
  [/^Use the simple past passive\. These [a-z]+ were ___ by our class last year\.$/,2]
];
export function grammar(prompt,options){
  const prefix='Complete the sentence in standard English. ';
  if(!prompt.startsWith(prefix))return null;
  const rule=sentences.find(([pattern])=>pattern.test(prompt.slice(prefix.length)));
  if(!rule)return null;
  const forms=verbs.find(row=>options.every(o=>row.includes(o)||(row[0]==='see'&&o==='seing')));
  return forms?.[rule[1]]??null;
}
