import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {validate} from './bank.mjs';

function id(key){
  const h=createHash('sha256').update('prepjk-beta-v1/'+key).digest('hex');
  return [h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'a'+h.slice(17,20),h.slice(20,32)].join('-');
}

export function papers(){
  const sections=new Map();
  let subject;
  function add(topic,prompt,answer,explanation,others,difficulty='medium'){
    const questions=sections.get(subject)??[];
    sections.set(subject,questions);
    const key=id(subject+'/'+prompt);
    const n=Number.parseInt(key.slice(0,4),16);
    const offsets=[-1,1,-2,2,3,-3,4,5,6,7,8,9];
    const distractors=others??offsets.map(x=>answer+x).filter(x=>x>=0);
    const options=distractors.map(String).sort((a,b)=>id(key+a).localeCompare(id(key+b))).slice(0,3);
    const correct=n%4;
    options.splice(correct,0,String(answer));
    questions.push({id:key,revision:1,...validate({subject,topic,prompt,options,correct,
      explanation,difficulty,source:'PrepJK original beta practice • generated, pending editorial review'})});
  }
  subject='Quantitative aptitude';
  for(let i=1;i<=10;i++){
    const a=i+3,b=2*i+7,c=10+i;
    add('Percentages',`A shop reduces a ₹${100*b} price by ${c}%. What is the new price in rupees?`,b*(100-c),`Pay ${100-c}% of ₹${100*b}, or ₹${b*(100-c)}.`,[b*c,b*(100+c),b*(99-c)]);
    add('Ratio',`Split ${(a+b)*c} seats in the ratio ${a} to ${b}. How many go to the smaller group?`,a*c,`Each of the ${a+b} parts represents ${c} seats. Take ${a} parts.`);
    add('Algebra',`Solve for x if ${a}x − ${b} = ${a*c-b}.`,c,`Add ${b} and divide by ${a}.`);
    add('Averages',`The mean of ${a} readings is ${b}. A reading of ${b+2*(a+1)} is added. Find the new mean.`,b+2,`The excess over the old mean is ${2*(a+1)}. Spread it over ${a+1} readings.`);
    add('Time and work',`A crew of ${2*a} workers takes ${c} days. At equal constant rates, how many days would ${a} workers take?`,2*c,'Halving the crew doubles the time.');
    add('Speed',`A train travelling at ${18*a} km/h passes a pole in ${c} seconds. Find its length in metres.`,5*a*c,`Multiply ${5*a} m/s by ${c} seconds.`,[5*a*(c-1),18*a*c,5*a*(c+2)]);
    add('Interest',`Find the simple interest in rupees on ₹${100*c} at ${a}% per year for 3 years.`,3*c*a,`Annual interest is ₹${c*a}. Multiply by three.`,[c*a,2*c*a,3*c*a+100*c]);
    add('Geometry',`A rectangular field has perimeter ${2*(a+b)} m and width ${a} m. Find its area in square metres.`,a*b,`Length is half the perimeter minus width, or ${b} m. Multiply by ${a}.`);
    add('Number properties',`What is the greatest common divisor of ${5*b} and ${8*b}?`,b,`Both share ${b}. The remaining factors 5 and 8 are coprime.`,[5*b,8*b,40*b]);
    add('Profit',`An item sells for ₹${c*(100+a)} at a profit of ${a}% on cost. Find its cost in rupees.`,100*c,`Divide the selling price by ${100+a} and multiply by 100.`,[100*c-a*c,100*c+a*c,100*c+100]);
    add('Probability',`A bag contains ${a} red and ${b} blue balls. Two are drawn without replacement. Given a blue first, what is the probability of red next?`,a+'/'+(a+b-1),`All ${a} red balls remain among ${a+b-1} balls.`,[a+'/'+(a+b),(a-1)+'/'+(a+b-1),(b-1)+'/'+(a+b-1)]);
    add('Sequences',`Find the sum of the first ${2*a} positive multiples of ${c}.`,a*(2*a+1)*c,`Pair opposite ends to form ${a} pairs each worth ${(2*a+1)*c}.`,[a*(2*a-1)*c,2*a*a*c,2*a*(2*a+1)*c]);
  }
  subject='Reasoning';
  const days='Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' ');
  const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for(let i=1;i<=10;i++){
    const a=i+2,b=3*i+8,c=12+i;
    const seq=f=>[0,1,2,3,4].map(f).join(', ');
    add('Series',`Continue the constant second-difference series ${seq(k=>b+k*k+a*k)}.`,b+25+5*a,`The gaps rise by two each time. Add ${a+9} next.`);
    add('Series',`The same multiplier and increment apply at each step. Continue ${seq(k=>(a+1)*2**k-1)}.`,(a+1)*32-1,'Double the previous number and add one.');
    add('Ranking',`Zoya ranks ${a} from the front and ${b} from the back. How many people are in line?`,a+b-1,'Add both ranks and subtract one for Zoya.');
    add('Ordering',`In a line of ${b+c}, Sam is number ${a} from the left and Ali is number ${c} from the right. How many stand between them?`,b-a,`Ali is number ${b+1} from the left. Subtract the smaller rank and one.`);
    add('Directions',`Walk ${5*a} m north, ${4*a} m east and ${2*a} m south. How far in metres are you from the start in a straight line?`,5*a,`The net legs are ${3*a} and ${4*a} m, a scaled 3–4–5 triangle.`,[3*a,4*a,7*a]);
    add('Calendar',`Today is ${days[i%7]}. What day will it be in ${b} days?`,days[(i+b)%7],`Ignore whole weeks and move forward ${b%7} days.`,days.filter(d=>d!==days[(i+b)%7]));
    if(i===10) add('Clocks','At 10:20, what is the smaller angle between the clock hands in degrees?',170,'The hands are at 310 and 120 degrees. The smaller angle is 360 - 190 = 170 degrees.',[190,160,180]);
    else add('Clocks',`What is the smaller angle in degrees between the hands at ${i}:20?`,Math.abs(30*i-110),`The minute hand is at 120° and the hour hand at ${30*i+10}° clockwise from twelve. Take the absolute difference.`);
    add('Sets',`Of ${b+c} students, ${b} play cricket, ${c} play football and ${a} play neither. How many play both?`,a,`Subtract the union of ${b+c-a} from the sum of the two counts.`);
    add('Cubes',`A cube painted on all faces is cut into ${a**3} identical small cubes in a regular grid. How many have exactly two painted faces?`,12*(a-2),`Each of 12 edges contributes ${a-2} non-corner cubes.`,[8,12*a,12*(a-1)]);
    const word='MAP SUN KEY BOX JAM PEN FOX SKY CUP BAG'.split(' ')[i-1];
    const shift=k=>[...word].map(x=>letters[(letters.indexOf(x)+k)%26]).join('');
    add('Coding',`Shift each letter forward ${i} places, wrapping after Z. How is ${word} written?`,shift(i),`The first letter becomes ${shift(i)[0]}. Apply the same shift to the other two.`,[shift(i-1),shift(i+1),shift(26-i)]);
    add('Letter values',`With A = 1 through Z = 26, what is the sum for ${word}?`,[...word].reduce((s,x)=>s+letters.indexOf(x)+1,0),[...word].map(x=>letters.indexOf(x)+1).join(' + ')+ ' gives the total.');
    add('Operators',`Define x ★ y as x² − y. Evaluate (${a} ★ ${i}) ★ ${b}.`,(a*a-i)**2-b,`The inner operation gives ${a*a-i}. Square this and subtract ${b}.`,[a*a-i-b,(a*a-i)**2+b,(a*a+i)**2-b]);
  }
  subject='Computer knowledge';
  const definitions=`Hardware|ALU:performs arithmetic and logical operations|RAM:holds volatile working data for active applications|SSD:stores files on nonvolatile flash without moving parts|GPU:accelerates parallel graphics calculations|NIC:provides a computer's network interface|UPS:supplies temporary backup power
Networking|DNS:resolves domain names to IP addresses|DHCP:automatically leases IP addresses to clients|SMTP:transfers outgoing email between mail servers|IMAP:synchronizes mail folders with a server|HTTP:defines web requests and responses|NTP:synchronizes clocks across a network
Spreadsheets|SUM:adds numeric values|AVERAGE:returns the arithmetic mean|COUNT:counts numeric cells in a range|COUNTA:counts nonempty cells including text|MAX:returns the largest number|MIN:returns the smallest number
Databases|SELECT:retrieves rows from a table|INSERT:adds new rows|UPDATE:changes values in existing rows|DELETE:removes rows while preserving the table definition|DROP TABLE:removes a table definition and its data|ORDER BY:sorts query results
File types|PNG:stores losslessly compressed raster images with optional transparency|SVG:describes vector graphics using XML|CSV:represents records as comma-separated fields|PDF:preserves fixed page layouts for document exchange|MP3:encodes compressed audio using MPEG Audio Layer III|ZIP:bundles files into a compressed archive
Operating systems|Scheduler:chooses the next ready task to run|Device driver:lets the operating system communicate with specific hardware|Shell:interprets user command lines|File system:organizes stored files and directories|Bootloader:loads the operating system kernel at startup|Print spooler:queues jobs for a printer
Data structures|Stack:removes the most recently pushed element first|FIFO queue:removes the earliest enqueued item first|Binary tree:organizes nodes with at most two children each|Hash table:maps keys to buckets using a hash function|Linked list:connects successive elements using references|Array:stores a sequence in contiguous indexed slots in C
Word processing|Mail merge:creates personalized letters from a recipient list|Track changes:records edits for later acceptance or rejection|Footer:places recurring content in the bottom margin|Thesaurus:suggests synonyms for a selected word|Find and replace:substitutes matching text throughout a document|Page break:forces subsequent text onto a new page
Web technology|HTML:defines the structure of a web page|CSS:specifies presentation rules for web elements|JavaScript:runs interactive scripts directly in standard browsers|URL:identifies the location of a web resource|Cookie:stores a small value that a browser can send back with matching requests|Browser cache:retains copies of resources to reduce repeated downloads
HTML elements|a:creates a hyperlink when given an href attribute|img:embeds an image|ol:creates an ordered list|tr:defines a table row|textarea:provides a multiline text input|h1:denotes a top-level heading`;
  for(const line of definitions.split('\n')){
    const [topic,...pairs]=line.split('|');
    const names=pairs.map(p=>p.split(':')[0]);
    for(const pair of pairs){
      const [name,meaning]=pair.split(':');
      add(topic,`Which option ${meaning}?`,name,`${name} ${meaning}.`,names.filter(x=>x!==name),'easy');
    }
  }
  for(let i=1;i<=10;i++){
    const a=i+3,b=i*7+19;
    add('Binary',`Convert binary ${b.toString(2)} to decimal.`,b,[...b.toString(2)].reverse().flatMap((x,k)=>x==='1'?[2**k]:[]).join(' + ')+' gives the decimal value.');
    add('Hexadecimal',`Write decimal ${b+8} in hexadecimal.`,(b+8).toString(16).toUpperCase(),`Divide by 16. The quotient is ${Math.floor((b+8)/16)} and the remainder is ${(b+8)%16}.`,[b+7,b+9,b+24].map(x=>x.toString(16).toUpperCase()));
    add('Storage',`How many KiB are in ${a} MiB?`,a*1024,'One MiB equals 1024 KiB.',[a*1000,a*1024*8,a*512]);
    add('Spreadsheets',`Cells A1 through A3 contain ${a}, ${b} and 2 respectively. What does =A1+A2*A3 return?`,a+2*b,'Multiplication precedes addition.',[2*(a+b),a+b+2,a*b+2]);
    add('Logic',`Calculate the decimal result of bitwise AND between ${b} and 15.`,b%16,'The mask 15 retains only the lowest four bits, equivalent to the remainder after division by 16.');
    add('Programming',`A counter starts at ${a}. A loop adds ${i} on each of ${a} iterations. What is its final value?`,a*(i+1),`Add ${a*i} to the starting value.`);
  }
  subject='English';
  const words=`abundant:plentiful|scarce:rare|brief:short|vivid:striking|fragile:delicate|durable:long-lasting
candid:frank|timid:shy|diligent:hardworking|prudent:wise|hostile:unfriendly|amiable:friendly
conceal:hide|reveal:disclose|abandon:desert|retain:keep|obtain:acquire|forbid:prohibit
commence:begin|cease:stop|hasten:hurry|delay:postpone|expand:enlarge|diminish:reduce
ancient:very old|recent:new|remote:distant|vacant:empty|costly:expensive|genuine:authentic
obstacle:barrier|remedy:cure|hazard:danger|benefit:advantage|defect:flaw|custom:tradition
accurate:correct|ambiguous:open to multiple interpretations|obvious:clear|complex:complicated|trivial:unimportant|essential:necessary
assist:help|oppose:resist|praise:commend|criticize:find fault with|imitate:copy|inspect:examine
reluctant:unwilling|eager:keen|weary:tired|furious:very angry|anxious:worried|contented:satisfied
prosperity:wealth|poverty:destitution|liberty:freedom|loyalty:faithfulness|harmony:agreement|conflict:dispute`;
  for(const line of words.split('\n')){
    const pairs=line.split('|').map(x=>x.split(':'));
    for(const [word,meaning] of pairs)
      add('Vocabulary',word==='anxious'?'Mira felt anxious about the storm and could not sleep. What does “anxious” mean here?':`Which meaning is closest to “${word}”?`,meaning,`“${word}” can mean “${meaning}”.`,pairs.map(x=>x[1]).filter(x=>x!==meaning),'easy');
  }
  const verbs=`write wrote written letters
take took taken photographs
eat ate eaten apples
see saw seen eagles
buy bought bought notebooks
draw drew drawn portraits
grow grew grown tomatoes
sell sold sold tickets
make made made toys
choose chose chosen books`;
  for(const line of verbs.split('\n')){
    const [base,past,part,obj]=line.split(' ');
    const third=base==='choose'?'chooses':base+'s';
    const ing=base==='see'?'seeing':base.replace(/e$/,'')+'ing';
    const forms=[...new Set([base,past,part,third,ing])];
    function fill(topic,sentence,answer,rule){
      add(topic,'Complete the sentence in standard English. '+sentence,answer,
        sentence.replace('___',answer)+' '+rule,forms.filter(x=>x!==answer));
    }
    fill('Simple past',`Yesterday Mira ___ three ${obj}.`,past,'A completed action yesterday takes the simple past.');
    fill('Perfect aspect',`They have already ___ the ${obj}.`,part,'Have takes a past participle.');
    fill('Agreement',`Use the simple present. Each of the students ___ ${obj} every week as part of the current routine.`,third,'Each takes a singular verb in the simple present.');
    fill('Modals',`Can you ___ these ${obj} tomorrow?`,base,'Use the base form after can.');
    fill('Gerunds',`The children enjoy ___ ${obj}.`,ing,'Enjoy takes a gerund as its verb complement.');
    fill('Passive voice',`Use the simple past passive. These ${obj} were ___ by our class last year.`,part,'The passive uses a form of be and the past participle.');
  }
  return [...sections].map(([name,questions])=>{
    assert.equal(questions.length,120);
    assert.equal(new Set(questions.map(q=>q.id)).size,120);
    questions.sort((a,b)=>a.id.localeCompare(b.id));
    return {id:id(name),revision:1,status:'draft',title:name+' • Beta mock 01',
      minutes:120,marks:1,penalty:0.25,questions,exam:null,plan:null};
  });
}
