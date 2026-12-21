import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Invalid, object, openStore } from './store.mjs';
import { mcpServer } from './mcp.mjs';
import { spec } from './openapi.mjs';

const types = {
  html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
  wasm: 'application/wasm', webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon'
};

async function body(req, requireObject = true) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Invalid('Use Content-Type: application/json.', 415);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Invalid('Request exceeds 1 MB.', 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    return requireObject ? object(value) : value;
  }
  catch { throw new Invalid('Expected a JSON object.'); }
}

function checkLocal(req) {
  const host = req.headers.host;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? '')) throw new Invalid('Local requests only.', 403);
  const origin = req.headers.origin;
  if (origin && origin !== 'http://' + host && origin !== 'https://' + host) throw new Invalid('Cross-origin request.', 403);
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new Invalid('Cross-site request.', 403);
}

export function app(file) {
  const db = openStore(file);
  const mcp = mcpServer();
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
    function json(result, status = 200) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    }
    try {
      checkLocal(req);
      const { pathname: path, searchParams } = new URL(req.url, 'http://localhost');
      const method = req.method;
      const date = searchParams.get('date');
      if (path === '/mcp') return await mcp(req,res,body,json,server.address().port);
      const match = path.match(/^\/api\/(tasks|categories)\/([1-9]\d*)$/);
      const id = Number(match?.[2]);
      if (method === 'GET' || method === 'HEAD') {
        if (path === '/health') return json({ ok: true });
        if (path === '/openapi.json') return json(spec);
        if (path === '/api/categories') return json(db.categories());
        if (path === '/api/tasks') return json(db.list(date));
        if (path === '/api/day') return json({ tasks: db.list(date), categories: db.categories() });
        if (path === '/api/search') return json(db.search(searchParams.get('q')));
        if (match?.[1] === 'tasks') return json(db.get(id));
        const name = path === '/' ? 'index.html' : path.slice(1);
        const ext = name.split('.').at(-1);
        if (/^[a-z0-9_-]+\.[a-z]+$/.test(name) && Object.hasOwn(types, ext)) {
          const file = readFileSync(new URL('./public/' + name, import.meta.url));
          res.writeHead(200, { 'Content-Type': types[ext], 'Cache-Control': 'no-cache' });
          return res.end(file);
        }
      } else if (method === 'POST') {
        const input = await body(req);
        if (path === '/api/tasks') {
          const { created, task } = db.create(input);
          return json(task, created ? 201 : 200);
        }
        if (path === '/api/import') return json(db.batch(input));
        if (path === '/api/categories') return json(db.saveCategory(input), 201);
        if (path === '/api/welcome') {
          db.welcome(input.date);
          return json({ ok: true });
        }
      } else if (method === 'PATCH' && match) {
        const input = await body(req);
        return json(match[1] === 'tasks' ? db.patch(id, input) : db.saveCategory(input, id));
      } else if (method === 'DELETE') {
        if (path === '/api/samples') return json({ removed: db.clearSamples() });
        if (match) {
          if (match[1] === 'tasks') db.remove(id);
          else db.removeCategory(id);
          return json({ ok: true });
        }
      }
      return json({ error: 'Not found.' }, 404);
    } catch (error) {
      if (error instanceof Invalid) return json({ error: error.message }, error.status);
      if (error.code === 'ENOENT') return json({ error: 'Not found.' }, 404);
      console.error('Request failed', error.code ?? error.name);
      json({ error: 'Could not complete the request.' }, 500);
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.env.DATA_DIR || 'data';
  mkdirSync(dir, { recursive: true });
  const server = app(join(dir, 'daybook.sqlite'));
  const port = Number(process.env.PORT || 4317);
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Daybook listening on port ' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
}
