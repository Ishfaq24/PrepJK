import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';

// Never use the application's database credentials, cluster or data directory.
export async function withCluster(run){
 const bin=process.env.PREPJK_PG_BIN||(process.platform==='win32'?'C:/Program Files/PostgreSQL/17/bin':'');
 const exec=(name,args)=>execFileSync(join(bin,name+(process.platform==='win32'?'.exe':'')),args,
   {windowsHide:true,stdio:['ignore',name==='pg_ctl'?'ignore':'pipe','inherit'],timeout:60000});
 const probe=createServer().listen(0,'127.0.0.1');
 await once(probe,'listening');
 const port=probe.address().port;
 await new Promise(resolve=>probe.close(resolve));
 const dir=await mkdtemp(join(tmpdir(),'prepjk-load-'));
 const data=join(dir,'cluster'),password=randomBytes(24).toString('hex');
 const ctl=(...args)=>exec('pg_ctl',['-D',data,'-w',...args]);
 let started=false;
 try{
   console.log(exec('postgres',['--version']).toString().trim());
   const pw=join(dir,'password');
   await writeFile(pw,password+'\n',{mode:0o600});
   exec('initdb',['-D',data,'-U','load_admin','--encoding=UTF8','--no-locale','-A','scram-sha-256','--pwfile='+pw]);
   await rm(pw);
   try{ctl('start','-l',join(dir,'server.log'),'-o','-h 127.0.0.1 -p '+port);}
   catch(error){console.error(await readFile(join(dir,'server.log'),'utf8'));throw error;}
   started=true;
   await run('postgresql://load_admin:'+password+'@127.0.0.1:'+port+'/postgres');
 }finally{
   if(started||existsSync(join(data,'postmaster.pid')))ctl('stop','-m','fast');
   await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:250});
 }
}
