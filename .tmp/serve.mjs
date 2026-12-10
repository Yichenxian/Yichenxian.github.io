import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.png':'image/png', '.json':'application/json' };
http.createServer((req,res)=>{
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/escape.html';
  const f = path.join(root, p);
  fs.readFile(f, (e,buf)=>{
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
      'Cache-Control':'no-store'});
    res.end(buf);
  });
}).listen(4321, '127.0.0.1', ()=>console.log('serving on 4321'));
