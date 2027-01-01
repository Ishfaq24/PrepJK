import {migrateSQLite,migratePostgres} from './migrations.mjs';
import {postgresPool} from './postgres.mjs';
function checkChanges(count,required){
  if(required&&!count)throw Object.assign(Error('Account changed. Refresh the user list.'),{status:409});
}
const insertQuestion='INSERT INTO question_versions(id,revision,actor,changed,event,state) VALUES (?,?,?,?,?,?)';
export async function database(file=process.env.SQLITE_FILE||'prepjk.sqlite',url,observeQuery){
  if(url){
    const pool=await postgresPool(url);
    try{
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        await migratePostgres(client);
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error;}
      finally{client.release();}
    }
    catch{await pool.end();throw Error('PostgreSQL initialization failed. Run npm run db:check and verify schema permissions.');}
    const query=(sql,args)=>{
      let n=0;
      const statement=sql.replace(/\?/g,()=>'$'+(++n));
      if(!observeQuery)return pool.query(statement,args);
      const start=performance.now();
      return pool.connect().then(async client=>{
        const acquired=performance.now();
        try{return await client.query(statement,args);}
        finally{
          client.release();
          observeQuery(sql,acquired-start,performance.now()-acquired);
        }
      });
    };
    return {
      dialect:"postgres",
      one:async(sql,...args)=>(await query(sql,args)).rows[0],
      all:async(sql,...args)=>(await query(sql,args)).rows,
      run:async(sql,...args)=>(await query(sql,args)).rowCount,
      async batch(statements,requireFirstChange=false){
        const client=await pool.connect();
        try{
          await client.query('BEGIN');
          for(const [sql,...args] of statements){
            let i=0;
            const result=await client.query(sql.replace(/\?/g,()=>'$'+(++i)),args);
            checkChanges(result.rowCount,requireFirstChange);
            requireFirstChange=false;
          }
          await client.query('COMMIT');
        }catch(e){
          await client.query('ROLLBACK');
          throw e;
        }finally{client.release();}
      },
      async writeBank(select,prepare){
        const client=await pool.connect();
        try{
          await client.query('BEGIN');
          await client.query('LOCK TABLE question_versions IN SHARE ROW EXCLUSIVE MODE');
          const rows=prepare((await client.query(select)).rows);
          let i=0;
          const sql=insertQuestion.replace(/\?/g,()=>'$'+(++i));
          for(const row of rows)await client.query(sql,row);
          await client.query('COMMIT');
          return {imported:rows.length};
        }catch(error){
          await client.query('ROLLBACK');
          throw error;
        }finally{client.release();}
      },
      close:()=>pool.end()
    };
  }
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(file);
  try{migrateSQLite(db);}catch(error){db.close();throw error;}
  // Bound dynamic SQL variants and keep statements local to this connection.
  const statements=new Map();
  function prepare(sql){
    if(sql.length>8192)return db.prepare(sql);
    if(statements.has(sql))return statements.get(sql);
    const statement=db.prepare(sql);
    if(statements.size>=96)statements.delete(statements.keys().next().value);
    statements.set(sql,statement);
    return statement;
  }
  return {
    one:(sql,...args)=>prepare(sql).get(...args),
    all:(sql,...args)=>prepare(sql).all(...args),
    run:(sql,...args)=>prepare(sql).run(...args).changes,
    batch(statements,requireFirstChange=false){
      db.exec('BEGIN IMMEDIATE');
      try{
        for(const [sql,...args] of statements){
          const result=prepare(sql).run(...args);
          checkChanges(result.changes,requireFirstChange);
          requireFirstChange=false;
        }
        db.exec('COMMIT');
      }catch(e){
        db.exec('ROLLBACK');
        throw e;
      }
    },
    writeBank(select,prepare){
      db.exec('BEGIN IMMEDIATE');
      try{
        const rows=prepare(db.prepare(select).all());
        const insert=db.prepare(insertQuestion);
        for(const row of rows)insert.run(...row);
        db.exec('COMMIT');
        return {imported:rows.length};
      }catch(error){
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close:()=>{statements.clear();db.close();}
  };
}

