import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files=new Map([
  ['index.html','text/html'],
  ['reflections.html','text/html'],
  ['menu.html','text/html'],
  ['opalwake-logo.png','image/png'],
  ['opalwake.css','text/css'],
  ['opalwake.js','text/javascript'],
  ['opalwake.mjs','text/javascript'],
  ['README.md','text/plain']
]);
const port=Number(process.env.PORT || 4173);
createServer(async (req,res)=>{
  const name=req.url.split('?')[0].slice(1) || 'index.html';
  if (!files.has(name)) return res.writeHead(404).end();
  try {
    const data=await readFile(new URL('dist/'+name,import.meta.url));
    res.writeHead(200,{'Content-Type':files.get(name)+'; charset=utf-8'}).end(data);
  } catch {
    res.writeHead(404).end('Run npm run build first.');
  }
}).listen(port,'0.0.0.0',()=>console.log(`Opalwake: http://localhost:${port}/`));
