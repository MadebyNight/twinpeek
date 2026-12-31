import http from 'node:http';
import { readFile } from 'node:fs/promises';
import './build.mjs';
const port = Number(process.env.PORT || 4173);
http.createServer(async (req, res) => {
  const pathname = req.url.split('?')[0];
  const demo = ['/one-frame/', '/one-frame/index.html'].includes(pathname);
  if (!demo && !['/', '/index.html'].includes(pathname)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(await readFile(demo ? 'dist/one-frame/index.html' : 'dist/index.html'));
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
