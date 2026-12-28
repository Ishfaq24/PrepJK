export function poolOptions(value){
  let url;
  try{url=new URL(value);}catch{throw Error('Set a valid PostgreSQL DATABASE_URL.');}
  if(!['postgresql:','postgres:'].includes(url.protocol)||!url.hostname)
    throw Error('Expected a PostgreSQL connection URL.');
  const host=url.hostname.toLowerCase();
  if(host==='host'||(url.username==='USER'&&url.password==='PASSWORD'))
    throw Error('DATABASE_URL still contains template values. Replace the example URL in .env with your pooled Neon connection string.');
  const neon=host.endsWith('.neon.tech');
  const options={connectionTimeoutMillis:10000,max:5};
  if(neon){
    // Prevent URL SSL parameters from overriding certificate verification.
    for(const key of ['ssl','sslmode','sslcert','sslkey','sslrootcert','channel_binding'])url.searchParams.delete(key);
    options.ssl={rejectUnauthorized:true};
    options.enableChannelBinding=true;
  }
  return {...options,connectionString:url.href};
}

export async function postgresPool(url){
  const options=poolOptions(url);
  const pg=await import('pg').catch(()=>{throw Error('PostgreSQL driver unavailable. Run npm install.');});
  const pool=new pg.Pool(options);
  pool.on('error',()=>console.error('An idle PostgreSQL connection was lost.'));
  return pool;
}
