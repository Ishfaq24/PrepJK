// Original demonstration items, not official JKSSB papers or expert-reviewed launch content.
const q=(id,subject,prompt,options,correct,explanation)=>({id,subject,prompt,options,correct,explanation});
const questions=[
q('q1','Quantitative aptitude','A number is increased by 20% and then decreased by 20%. What is the net change?',['No change','4% decrease','4% increase','8% decrease'],1,'Multiplying 1.2 by 0.8 gives 0.96, a decrease of 4%.'),
q('q2','Reasoning','Find the next number: 3, 8, 15, 24, 35, …',['46','48','49','50'],1,'The differences are 5, 7, 9 and 11; the next difference is 13, giving 48.'),
q('q3','Computer knowledge','Which of these is volatile memory?',['SSD','ROM','RAM','Flash storage'],2,'RAM normally loses its contents when power is removed.'),
q('q4','English','Choose the correct sentence.',['She have completed the test.','She has completed the test.','She having completed the test.','She has complete the test.'],1,'The present perfect uses has/have followed by the past participle.'),
q('q5','Quantitative aptitude','Two pipes fill a tank in 6 and 12 hours respectively. How long do they take together?',['3 hours','4 hours','8 hours','9 hours'],1,'Their combined rate is 1/6 + 1/12 = 1/4 tank per hour.'),
q('q6','Reasoning','All roses are flowers. Some flowers are red. Which conclusion necessarily follows?',['All roses are red','Some roses are red','No roses are red','None of these conclusions'],3,'The red flowers need not include roses, so none of the first three claims follows.'),
q('q7','Computer knowledge','Match the following: 1. CPU; 2. DNS; 3. HTTPS. A. Domain name resolution; B. Instruction execution; C. Encrypted web transport.',['1-A, 2-B, 3-C','1-B, 2-A, 3-C','1-C, 2-A, 3-B','1-B, 2-C, 3-A'],1,'CPU executes instructions, DNS resolves domain names, and HTTPS protects web transport.'),
q('q8','English','Choose the synonym of “meticulous”.',['Careless','Precise','Hasty','Indifferent'],1,'Meticulous means very careful and attentive to detail.'),
q('q9','Quantitative aptitude','If 3x + 7 = 28, find x.',['5','6','7','9'],2,'Subtract 7 to get 3x = 21; divide by 3 to obtain 7.'),
q('q10','Reasoning','A person faces north, turns right, then turns left twice. Which direction are they facing?',['North','South','East','West'],3,'North → east → north → west.'),
q('q11','Computer knowledge','Assertion: An index can speed up database searches. Reason: An index can reduce the rows or pages examined by a query.',['Both true; reason explains assertion','Both true; reason does not explain assertion','Assertion true; reason false','Assertion false; reason true'],0,'A suitable index lets the database locate data without scanning every row.'),
q('q12','English','Fill the blank: Neither of the two answers ___ correct.',['are','were','is','have been'],2,'Neither is treated as singular in standard formal usage here.'),
q('q13','Quantitative aptitude','The mean of 4, 7, 9 and 12 is:',['7','8','9','10'],1,'Their sum is 32; 32/4 = 8.'),
q('q14','Reasoning','Choose the odd one out.',['Triangle','Square','Circle','Rectangle'],2,'A circle has no straight sides; the others are polygons.'),
q('q15','Computer knowledge','Which statement is incorrect?',['A byte has eight bits','An operating system manages resources','A primary key identifies a row','RAM is generally non-volatile'],3,'Ordinary RAM is volatile, not non-volatile.'),
q('q16','English','Choose the antonym of “scarce”.',['Rare','Limited','Abundant','Insufficient'],2,'Abundant means plentiful, the opposite of scarce.'),
q('q17','Quantitative aptitude','A shop sells an item costing ₹800 for ₹920. What is its profit percentage?',['12%','15%','18%','20%'],1,'Profit = 120; 120/800 × 100 = 15%.'),
q('q18','Reasoning','If the code shifts each letter one forward, how is DOG written?',['EPH','CNG','EOG','FPI'],0,'D→E, O→P, G→H.'),
q('q19','Computer knowledge','Which protocol is commonly used to transfer web pages?',['SMTP','HTTP','FTP','SSH'],1,'HTTP is the Hypertext Transfer Protocol.'),
q('q20','English','Choose the correctly spelled word.',['Accomodate','Acommodate','Accommodate','Accomadate'],2,'Accommodate contains two c letters and two m letters.'),
q('q21','Quantitative aptitude','What is the simple interest on ₹2,000 at 5% per annum for 3 years?',['₹100','₹200','₹300','₹350'],2,'Simple interest = 2000 × 0.05 × 3 = ₹300.'),
q('q22','Reasoning','In a queue of 18 people, R is seventh from the front. What is R’s position from the back?',['10th','11th','12th','13th'],2,'18 − 7 + 1 = 12.'),
q('q23','Computer knowledge','Which operation is most suited to a stack?',['First in, first out','Last in, first out','Random retrieval only','Sorting automatically'],1,'A stack follows last in, first out (LIFO).'),
q('q24','English','Identify the passive voice.',['The student solved the problem.','The problem was solved by the student.','The student is solving the problem.','Solve the problem.'],1,'The object becomes the subject in the passive voice.'),
];
const make=(id,title,description,minutes,qs)=>({id,revision:1,title,description,minutes,marks:1,penalty:.25,questions:qs});
export const tests=[
make('demo-mock','Mixed practice mock','Four subjects · sample CBT experience',24,questions),
...['Quantitative aptitude','Reasoning','Computer knowledge','English'].map((s,i)=>make('section-'+i,s+' practice','Topic-focused practice',8,questions.filter(q=>q.subject===s)))
];
