import {postgresPool} from './postgres.mjs';

let pool;
try{
  if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is missing. Configure .env or the process environment.');
  pool=await postgresPool(process.env.DATABASE_URL);
  const {rows}=await pool.query(`SELECT
    (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
    to_regclass('public.attempts') IS NOT NULL AS attempts`);
  console.log('PostgreSQL connection successful.');
  console.log('Database-side TLS:',rows[0].tls,'Existing public.attempts table:',rows[0].attempts);
}catch(e){
  const known=['ENOTFOUND','ETIMEDOUT','ECONNREFUSED','28P01','3D000','EAI_AGAIN'];
  console.error(!pool?e.message:'Connection check failed. '+(known.includes(e.code)?e.code:'Check connectivity, TLS and credentials.'));
  process.exitCode=1;
}finally{await pool?.end();}
