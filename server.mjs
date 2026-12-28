import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = new URL('./', import.meta.url);
const files = new Map([['/','public/index.html'],['/styles.css','public/styles.css'],['/app.mjs','src/app.mjs'],['/storage.mjs','src/storage.mjs'],['/engine.mjs','src/engine.mjs'],['/questions.mjs','src/questions.mjs']]);
const mime={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8'};
createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const file=files.get(path);
 if(!file){res.writeHead(404);return res.end('Not found');}
 try{const data=await readFile(fileURLToPath(new URL(file,root)));res.writeHead(200,{'Content-Type':mime[file.split('.').pop()], 'Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(500);res.end('Unable to load file');}
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Prototype ready on http://localhost:'+ (process.env.PORT||3000)));
