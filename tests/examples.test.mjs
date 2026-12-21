import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { app } from '../server.mjs';
const run = promisify(execFile);
const guide = name => readFileSync(new URL('../docs/' + name + '.md',import.meta.url),'utf8');
const commands = name => guide(name).split('\n').filter(line => line.startsWith('curl '));

test('run every documented curl example on an isolated notebook and retry deliveries', async t => {
  const server = app(':memory:');
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const port = server.address().port;
  async function curl(line) {
    // Pass argv directly, without evaluating shell input.
    const args = line.trim().slice(5).replace(':4317/',':' + port + '/')
      .match(/"[^"]*"|'[^']*'|[^\s]+/g).map(s => /^["']/.test(s) ? s.slice(1,-1) : s);
    const { stdout } = await run(process.platform === 'win32' ? 'curl.exe' : 'curl',args);
    return JSON.parse(stdout);
  }
  const api = commands('API'), mcp = commands('MCP');
  assert.equal(api.length,4);
  assert.equal(mcp.length,1);
  assert.deepEqual(await curl(api[0]),{ok:true});
  const one = await curl(api[3]);
  assert.deepEqual(one,JSON.parse(guide('API').split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0]));
  assert.deepEqual(await curl(api[3]),one);
  assert.equal((await curl(api[1])).created,2);
  assert.equal((await curl(api[1])).created,0);
  assert.equal((await curl(api[2])).tasks.length,3);
  const first = await curl(mcp[0]), retry = await curl(mcp[0]);
  assert.deepEqual(first.result.structuredContent,{ created:1,skipped:0,taskIds:[4] });
  assert.deepEqual(retry.result.structuredContent,{ created:0,skipped:1,taskIds:[4] });
  const singleArgs = JSON.parse(guide('MCP').split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0]);
  const message = JSON.parse(readFileSync(new URL('../examples/mcp.json',import.meta.url)));
  message.params.name = 'add_task';
  message.params.arguments = singleArgs;
  const reply = await fetch('http://127.0.0.1:' + port + '/mcp', {
    method:'POST',body:JSON.stringify(message),headers:{
      'Content-Type':'application/json', Accept:'application/json, text/event-stream',
      'Mcp-Method':'tools/call','Mcp-Name':'add_task','MCP-Protocol-Version':'2026-07-28'
    }
  });
  assert.equal((await reply.json()).result.structuredContent.created,1);
});

test('OpenAPI references resolve and operation names are unique', async t => {
  const server = app(':memory:');
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const spec = await (await fetch('http://127.0.0.1:' + server.address().port + '/openapi.json')).json();
  assert.equal(spec.openapi,'3.1.0');
  const ids = Object.values(spec.paths).flatMap(path => Object.values(path).map(op => op.operationId));
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(spec.paths['/api/import'].post.operationId,'importTasks');
  for (const [,ref] of JSON.stringify(spec).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)) {
    assert.ok(Object.hasOwn(spec.components.schemas,ref),ref);
  }
});
