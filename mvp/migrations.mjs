import {fields} from './ranking.mjs';
const schema=`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL,role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),started BIGINT NOT NULL,state TEXT NOT NULL,seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS question_versions(
  id TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  changed BIGINT NOT NULL, event TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(id,revision)
);
CREATE TABLE IF NOT EXISTS exam_versions(
  id TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  changed BIGINT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(id,revision)
);
CREATE TABLE IF NOT EXISTS mock_versions(
  id TEXT NOT NULL, revision INTEGER NOT NULL, status TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  changed BIGINT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(id,revision)
);
CREATE TABLE IF NOT EXISTS bookmarks(
  owner TEXT NOT NULL REFERENCES users(id), question_key TEXT NOT NULL,
  attempt TEXT NOT NULL REFERENCES attempts(id), PRIMARY KEY(owner,question_key)
);
CREATE TABLE IF NOT EXISTS profiles(
  owner TEXT PRIMARY KEY REFERENCES users(id), display_name TEXT NOT NULL, target_exam TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS recovery(
  owner TEXT PRIMARY KEY REFERENCES users(id), code_hash TEXT NOT NULL, salt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS report_events(
 id TEXT NOT NULL,revision INTEGER NOT NULL,owner TEXT NOT NULL REFERENCES users(id),
 question_key TEXT NOT NULL,actor TEXT NOT NULL REFERENCES users(id),changed BIGINT NOT NULL,
 state TEXT NOT NULL,PRIMARY KEY(id,revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS report_once ON report_events(owner,question_key) WHERE revision=1;
CREATE TABLE IF NOT EXISTS corrections(question_key TEXT PRIMARY KEY,state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS role_changes(
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), target TEXT NOT NULL REFERENCES users(id),
 previous_role TEXT NOT NULL,new_role TEXT NOT NULL,changed BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS competitions(
 id TEXT PRIMARY KEY,mock TEXT NOT NULL,revision INTEGER NOT NULL,starts BIGINT NOT NULL,
 ends BIGINT NOT NULL,actor TEXT NOT NULL REFERENCES users(id),state TEXT NOT NULL,UNIQUE(mock,revision)
);
CREATE TABLE IF NOT EXISTS entrants(
 event TEXT REFERENCES competitions(id),owner TEXT REFERENCES users(id),attempt TEXT UNIQUE REFERENCES attempts(id),
 PRIMARY KEY(event,owner)
);
CREATE TABLE IF NOT EXISTS practice_goals(
  owner TEXT PRIMARY KEY REFERENCES users(id),target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 300)
);
CREATE TABLE IF NOT EXISTS daily_entries(
  owner TEXT REFERENCES users(id),day_num INTEGER NOT NULL,attempt TEXT UNIQUE REFERENCES attempts(id),
  PRIMARY KEY(owner,day_num)
);

`;

// Append migrations in order. Existing installations adopt the idempotent baseline.
const ledger='CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied BIGINT NOT NULL)';
const versions='SELECT version FROM schema_migrations ORDER BY version';
const betaSchema=`CREATE TABLE IF NOT EXISTS beta_members(
  owner TEXT PRIMARY KEY REFERENCES users(id),joined BIGINT NOT NULL,interest TEXT NOT NULL,issue TEXT NOT NULL
);`;
const accessSchema=`
CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,actor TEXT REFERENCES users(id),expires BIGINT NOT NULL,status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS support_tickets(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),changed BIGINT NOT NULL,version INTEGER NOT NULL,state TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tickets_owner ON support_tickets(owner,changed);`;
const noticeSchema=`
CREATE TABLE IF NOT EXISTS announcements(id TEXT PRIMARY KEY,actor TEXT REFERENCES users(id),title TEXT NOT NULL,message TEXT NOT NULL,created BIGINT NOT NULL,expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS notice_reads(owner TEXT REFERENCES users(id),notice TEXT NOT NULL,PRIMARY KEY(owner,notice));
CREATE INDEX IF NOT EXISTS announcement_expiry ON announcements(expires);
CREATE INDEX IF NOT EXISTS competition_end ON competitions(ends);`;
const courseSchema=`
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY,actor TEXT REFERENCES users(id),version INTEGER NOT NULL,status TEXT NOT NULL,changed BIGINT NOT NULL,state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS enrollments(course TEXT REFERENCES courses(id),owner TEXT REFERENCES users(id),joined BIGINT NOT NULL,PRIMARY KEY(course,owner));
CREATE INDEX IF NOT EXISTS enrollment_owner ON enrollments(owner,course);`;
const billingSchema=`
CREATE TABLE IF NOT EXISTS billing(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),scope TEXT NOT NULL,label TEXT NOT NULL,amount INTEGER NOT NULL,created BIGINT NOT NULL,status TEXT NOT NULL,link TEXT UNIQUE,url TEXT,payment TEXT UNIQUE,paid BIGINT,expires BIGINT);
CREATE UNIQUE INDEX IF NOT EXISTS open_checkout ON billing(owner,scope) WHERE status IN ('creating','pending');
CREATE INDEX IF NOT EXISTS billing_owner ON billing(owner,created);`;
const commerceSchema=`
CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,plan TEXT NOT NULL,percent_off INTEGER NOT NULL,expires BIGINT NOT NULL,disabled INTEGER NOT NULL,actor TEXT REFERENCES users(id));
CREATE TABLE IF NOT EXISTS discounts(bill TEXT PRIMARY KEY REFERENCES billing(id),code TEXT REFERENCES coupons(code),saving INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pass_holds(bill TEXT PRIMARY KEY REFERENCES billing(id),actor TEXT REFERENCES users(id),changed BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS refund_totals(bill TEXT PRIMARY KEY REFERENCES billing(id),amount INTEGER NOT NULL);`;
const definitions=[schema,'','','',betaSchema,accessSchema,noticeSchema,courseSchema,billingSchema,commerceSchema];
export const latest=definitions.length;
export function tablesAt(version){
  return Array.from(definitions.slice(0,version).join('\n').matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g),m=>m[1]);
}
export const tables=tablesAt(latest);
function pending(rows,pg){
  if(rows.length>latest||rows.some(({version},i)=>version!==i+1))
    throw Error('Unsupported database migration history.');
  const open=pg?"(state::jsonb->>'submittedAt') IS NULL":"json_extract(state,'$.submittedAt') IS NULL";
  const {test,revision,score}=fields(pg);
  return [schema,`CREATE INDEX IF NOT EXISTS history_page ON attempts(owner,started,id);
    CREATE INDEX IF NOT EXISTS history_open ON attempts(owner) WHERE ${open};`,
    `CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
     CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);`,
    `CREATE INDEX IF NOT EXISTS mock_scores ON attempts(${test},${revision},owner) WHERE ${score} IS NOT NULL;`,betaSchema,accessSchema,noticeSchema,courseSchema,billingSchema,commerceSchema]
    .slice(rows.length).map((sql,i)=>sql+'\nINSERT INTO schema_migrations VALUES ('+(rows.length+i+1)+','+Date.now()+');');
}

export function migrateSQLite(db){
  db.exec('BEGIN IMMEDIATE');
  try{
    db.exec(ledger);
    for(const sql of pending(db.prepare(versions).all(),false))db.exec(sql);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

// Caller owns the transaction, including any restore that follows.
export async function migratePostgres(client){
  await client.query('SELECT pg_advisory_xact_lock(73291001)');
  await client.query(ledger);
  for(const sql of pending((await client.query(versions)).rows,true))await client.query(sql);
}
