// Fixed editorial expectations for known prompts. Unknown wording requires review.
// Never infer a key from the stored answer, explanation or position of an option.
const vocabulary=new Map([
  ['abandon','desert'],['abundant','plentiful'],['accurate','correct'],['ambiguous','open to multiple interpretations'],
  ['amiable','friendly'],['ancient','very old'],['anxious','worried'],['assist','help'],
  ['benefit','advantage'],['brief','short'],['candid','frank'],['cease','stop'],
  ['commence','begin'],['complex','complicated'],['conceal','hide'],['conflict','dispute'],
  ['contented','satisfied'],['costly','expensive'],['criticize','find fault with'],['custom','tradition'],
  ['defect','flaw'],['delay','postpone'],['diligent','hardworking'],['diminish','reduce'],
  ['durable','long-lasting'],['eager','keen'],['essential','necessary'],['expand','enlarge'],
  ['forbid','prohibit'],['fragile','delicate'],['furious','very angry'],['genuine','authentic'],
  ['harmony','agreement'],['hasten','hurry'],['hazard','danger'],['hostile','unfriendly'],
  ['imitate','copy'],['inspect','examine'],['liberty','freedom'],['loyalty','faithfulness'],
  ['obstacle','barrier'],['obtain','acquire'],['obvious','clear'],['oppose','resist'],
  ['poverty','destitution'],['praise','commend'],['prosperity','wealth'],['prudent','wise'],
  ['recent','new'],['reluctant','unwilling'],['remedy','cure'],['remote','distant'],
  ['retain','keep'],['reveal','disclose'],['scarce','rare'],['timid','shy'],
  ['trivial','unimportant'],['vacant','empty'],['vivid','striking'],['weary','tired']
]);

const computing=new Map([
  ['adds new rows','INSERT'],['changes values in existing rows','UPDATE'],
  ['removes rows while preserving the table definition','DELETE'],['retrieves rows from a table','SELECT'],
  ['sorts query results','ORDER BY'],['removes a table definition and its data','DROP TABLE'],
  ['synchronizes clocks across a network','NTP'],['defines web requests and responses','HTTP'],
  ['transfers outgoing email between mail servers','SMTP'],['synchronizes mail folders with a server','IMAP'],
  ['resolves domain names to IP addresses','DNS'],['automatically leases IP addresses to clients','DHCP'],
  ['provides a multiline text input','textarea'],['creates an ordered list','ol'],
  ['defines a table row','tr'],['embeds an image','img'],['denotes a top-level heading','h1'],
  ['creates a hyperlink when given an href attribute','a'],
  ['performs arithmetic and logical operations','ALU'],['accelerates parallel graphics calculations','GPU'],
  ['holds volatile working data for active applications','RAM'],['supplies temporary backup power','UPS'],
  ["provides a computer's network interface",'NIC'],['stores files on nonvolatile flash without moving parts','SSD'],
  ['counts numeric cells in a range','COUNT'],['counts nonempty cells including text','COUNTA'],
  ['returns the largest number','MAX'],['returns the smallest number','MIN'],
  ['adds numeric values','SUM'],['returns the arithmetic mean','AVERAGE'],
  ['removes the earliest enqueued item first','FIFO queue'],['removes the most recently pushed element first','Stack'],
  ['maps keys to buckets using a hash function','Hash table'],['connects successive elements using references','Linked list'],
  ['organizes nodes with at most two children each','Binary tree'],['stores a sequence in contiguous indexed slots in C','Array'],
  ['bundles files into a compressed archive','ZIP'],['describes vector graphics using XML','SVG'],
  ['stores losslessly compressed raster images with optional transparency','PNG'],
  ['preserves fixed page layouts for document exchange','PDF'],['represents records as comma-separated fields','CSV'],
  ['encodes compressed audio using MPEG Audio Layer III','MP3'],
  ['organizes stored files and directories','File system'],['interprets user command lines','Shell'],
  ['loads the operating system kernel at startup','Bootloader'],['queues jobs for a printer','Print spooler'],
  ['chooses the next ready task to run','Scheduler'],['lets the operating system communicate with specific hardware','Device driver'],
  ['forces subsequent text onto a new page','Page break'],['records edits for later acceptance or rejection','Track changes'],
  ['creates personalized letters from a recipient list','Mail merge'],['places recurring content in the bottom margin','Footer'],
  ['suggests synonyms for a selected word','Thesaurus'],['substitutes matching text throughout a document','Find and replace'],
  ['defines the structure of a web page','HTML'],['specifies presentation rules for web elements','CSS'],
  ['runs interactive scripts directly in standard browsers','JavaScript'],['identifies the location of a web resource','URL'],
  ['retains copies of resources to reduce repeated downloads','Browser cache'],
  ['stores a small value that a browser can send back with matching requests','Cookie']
]);

export function referenceAnswer(prompt){
  if(prompt==='Mira felt anxious about the storm and could not sleep. What does “anxious” mean here?')return 'worried';
  const word=/^Which meaning is closest to “([a-z]+)”\?$/.exec(prompt);
  if(word)return vocabulary.get(word[1])??null;
  const definition=/^Which option (.+)\?$/.exec(prompt);
  return definition?computing.get(definition[1])??null:null;
}
