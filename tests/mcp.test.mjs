import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { app } from '../server.mjs';

const example = JSON.parse(readFileSync(new URL('../examples/mcp.json',import.meta.url)));
const meta = example.params._meta;
const args = example.params.arguments;
const version = '2026-07-28';
async function setup(t) {
  const server = app(':memory:');
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function send(message, extra = {}, status = 200) {
    const headers = { 'Content-Type':'application/json', Accept:'application/json, text/event-stream', ...extra };
    const res = await fetch(origin+'/mcp',{ method:'POST',headers,
      body:typeof message === 'string' ? message : JSON.stringify(message) });
    const value = res.status === 202 ? null : await res.json();
    assert.equal(res.status,status,JSON.stringify(value));
    return value;
  }
  function modern(method, params = {}, overrides, status) {
    const message = {jsonrpc:'2.0',id:1,method,params:{_meta:meta,...params}};
    return send(message,{'MCP-Protocol-Version':version,'Mcp-Method':method,
      ...(params.name ? {'Mcp-Name':params.name} : {}),...overrides},status);
  }
  return {origin,send,modern};
}

test('modern discovery, schema, import, duplicate and REST interoperability', async t => {
  const { origin,modern } = await setup(t);
  const discovery = await modern('server/discover');
  assert.equal(discovery.result.resultType,'complete');
  assert.equal(discovery.result.supportedVersions[0], version);
  assert.ok(discovery.result.capabilities.tools);
  const { result } = await modern('tools/list');
  assert.deepEqual(result.tools.map(x=>x.name),['add_task','import_tasks']);
  assert.ok(result.tools[1].inputSchema.properties.tasks.items.required.includes('externalId'));
  const call = await modern('tools/call',example.params);
  const receipt = {created:1,skipped:0,taskIds:[1]};
  assert.deepEqual(call.result.structuredContent,receipt);
  assert.deepEqual(JSON.parse(call.result.content[0].text),receipt);
  const rest = await fetch(origin+'/api/import',{ method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args) });
  const batch = await rest.json();
  assert.equal(batch.created,0);
  assert.equal(batch.tasks[0].links[0].url,args.tasks[0].url);
  const again = await modern('tools/call',example.params);
  assert.equal(again.result.structuredContent.skipped,1);
  assert.equal(JSON.stringify(again).includes(args.tasks[0].title),false);
});

test('initialize, initialized notification, ping, tools/list and single task for legacy clients', async t => {
  const {send,origin} = await setup(t);
  for (const protocolVersion of ['2025-11-25','2025-06-18','2025-03-26']) {
    const init = await send({jsonrpc:'2.0',method:'initialize',id:0,
      params:{ protocolVersion, capabilities:{}, clientInfo:{name:'test',version:'1'} }});
    assert.equal(init.result.protocolVersion,protocolVersion);
    const headers = {'MCP-Protocol-Version':protocolVersion};
    assert.equal(await send({jsonrpc:'2.0',method:'notifications/initialized'},headers,202),null);
    assert.deepEqual((await send({jsonrpc:'2.0',method:'ping',id:1},headers)).result,{});
    assert.equal((await send({jsonrpc:'2.0',method:'tools/list',id:2},headers)).result.tools.length,2);
    const input = {source:'Client',date:args.date,title:'Demo task',externalId:protocolVersion};
    const call = await send({jsonrpc:'2.0',method:'tools/call',id:'test',
      params:{name:'add_task',arguments:input}},headers);
    assert.equal(call.id,'test');
    assert.equal(JSON.parse(call.result.content[0].text).created,1);
  }
  const tasks = await (await fetch(origin+'/api/tasks?date='+args.date)).json();
  assert.equal(tasks.length,3);
});

test('malformed transport, version and header errors cannot execute a tool', async t => {
  const {send,modern,origin} = await setup(t);
  assert.equal((await fetch(origin+'/mcp')).status,405);
  assert.equal((await send('{',{},400)).error.code,-32700);
  assert.equal((await send([example],{},400)).error.code,-32600);
  await send(example,{ Origin:'https://example.com' },403);
  await send(example,{ Accept:'application/json' },406);
  assert.equal((await modern('tools/call',example.params,{'Mcp-Name':'other'},400)).error.code,-32020);
  assert.equal((await modern('tools/list',{}, {'MCP-Protocol-Version':'invalid'},400)).error.code,-32022);
  assert.equal((await modern('unknown',{}, {},404)).error.code,-32601);
  assert.equal((await modern('tools/call',{name:'unknown'})).error.code,-32602);
  assert.equal((await (await fetch(origin+'/api/tasks?date='+args.date)).json()).length,0);
});

test('invalid agent payloads yield tool errors and no partial writes', async t => {
  const {modern,origin} = await setup(t);
  for (const task of [{title:'Missing ID'}, {title:'Bad link',externalId:'2',url:'file:///'},
    {title:'Unknown field',externalId:'2',other:true}, {title:'Invalid type',externalId:9}]) {
    const invalid = {...args,tasks:[...args.tasks,task]};
    const reply = await modern('tools/call',{name:'import_tasks',arguments:invalid});
    assert.equal(reply.result.isError,true);
    assert.ok(reply.result.content[0].text.length);
  }
  assert.deepEqual(await (await fetch(origin+'/api/tasks?date='+args.date)).json(),[]);
});

test('the MCP call limit applies across tools and leaves discovery available', async t => {
  const {modern} = await setup(t);
  for (let i = 0; i < 60; i++) {
    const reply = await modern('tools/call',{name:'add_task',arguments:{}});
    assert.equal(reply.result.isError,true);
  }
  const limited = await modern('tools/call',example.params,{},429);
  assert.equal(limited.error.code,-32000);
  assert.equal((await modern('tools/list')).result.tools.length,2);
});
