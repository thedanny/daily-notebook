import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app } from '../server.mjs';
import { openStore } from '../store.mjs';

const date = '2032-02-29';
async function client(t) {
  const server = app(':memory:');
  server.listen(0, '127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  return async (path, method = 'GET', data, status = 200, headers = {}) => {
    const res = await fetch(url + '/api/' + path, {
      method, headers: { 'Content-Type':'application/json', ...headers },
      body: data ? JSON.stringify(data) : undefined
    });
    const result = await res.json();
    assert.equal(res.status, status, result.error || path);
    return result;
  };
}

test('tasks, multiple hyperlinks, search, category edits and date changes', async t => {
  const request = await client(t);
  const cat = await request('categories','POST',{ name:'Test' },201);
  await request('categories','POST',{ name:'TEST' },409);
  const links = [{ url:'https://github.com/example/project', label:'Source' }, {url:'slack://open', label:'Chat'}];
  const task = await request('tasks','POST',{ date, title:'Task', links, categoryId:cat.id, notes:'Searchable' },201);
  assert.deepEqual(task.links, links);
  assert.equal((await request('search?q=SEARCHABLE'))[0].id, task.id);
  await request('categories/' + cat.id,'PATCH',{ name:'Updated', color:'blue', icon:'book' });
  assert.equal((await request('search?q=updated')).length,1);
  const edited = await request('tasks/' + task.id,'PATCH',{ date:'2032-03-01', done:true, starred:true });
  assert.equal(edited.done && edited.starred, true);
  assert.equal((await request('tasks?date=' + date)).length,0);
  assert.deepEqual((await request('tasks?date=2032-03-01'))[0], edited);
  await request('categories/' + cat.id,'DELETE');
  assert.equal((await request('tasks/' + task.id)).categoryId, null);
  await request('tasks/' + task.id,'DELETE');
  await request('tasks/' + task.id,'GET',null,404);
});

test('atomic imports, duplicate delivery and separate source namespaces', async t => {
  const request = await client(t);
  const batch = { source:'Test producer', date, tasks:[
    { title:'First', category:'Test', externalId:'1' },
    { title:'Second', externalId:'2', url:'https://example.com/' }
  ] };
  await request('import','POST',{...batch, tasks:[...batch.tasks, { title:'' }]},400);
  assert.equal((await request('tasks?date=' + date)).length,0);
  assert.equal((await request('categories')).length,3);
  const created = await request('import','POST',batch);
  assert.equal(created.created,2);
  await request('tasks/' + created.tasks[0].id,'PATCH',{done:true,title:'Edited'});
  const retry = await request('import','POST',batch);
  assert.equal(retry.created,0);
  assert.equal(retry.tasks[0].done,true);
  assert.equal(retry.tasks[0].title,'Edited');
  assert.equal((await request('import','POST',{...batch, source:'Other'})).created,2);
  assert.equal((await request('day?date=' + date)).tasks.length,4);
});

test('invalid dates, links, missing fields and malformed batches fail without changes', async t => {
  const request = await client(t);
  for (const invalid of [{date:'2031-02-29'}, {date:[date]}, {title:'  '}, {starred:'true'}, {categoryId:200},
    {url:'javascript:alert(1)'}, {url:'https://demo@example.com'}, {links:['file:///']}, {externalId:'1'}]) {
    await request('tasks', 'POST',{ date, title:'Test task', ...invalid },400);
  }
  await request('import','POST',{tasks:[]},400);
  await request('import','POST',{tasks:Array(201).fill({title:'Task',date})},400);
  assert.equal((await request('tasks?date=' + date)).length,0);
});

test('cross-origin browser writes and non-JSON posts are refused', async t => {
  const request = await client(t);
  const input = { date, title:'Task' };
  await request('tasks','POST',input,403,{Origin:'https://example.com'});
  await request('tasks','POST',input,415,{'Content-Type':'text/plain'});
  await request('import','POST',{tasks:['X'.repeat(1024*1024)]},413);
  assert.equal((await request('tasks?date=' + date)).length,0);
});

test('one-time examples can be cleared without losing edits or imported tasks', async t => {
  const request = await client(t);
  await request('welcome','POST',{ date });
  const initial = await request('tasks?date=' + date);
  assert.equal(initial.length,6);
  await request('tasks/' + initial[0].id,'PATCH',{ title:'Edited' });
  await request('tasks','POST',{ title:'New', date },201);
  assert.equal((await request('samples','DELETE')).removed,5);
  await request('welcome','POST',{ date });
  assert.deepEqual((await request('tasks?date=' + date)).map(x=>x.title),['Edited','New']);
});

test('an API import before first launch suppresses sample tasks', async t => {
  const request = await client(t);
  await request('import','POST',{date,tasks:[{title:'Task'}]});
  await request('welcome','POST',{date});
  assert.equal((await request('tasks?date=' + date)).length,1);
});

test('SQLite persists after close and reopen', t => {
  const dir = mkdtempSync(join(tmpdir(), 'daybook-test-'));
  t.after(() => rmSync(dir,{ recursive:true, force:true }));
  const path = join(dir,'test.sqlite');
  const db = openStore(path);
  const {task} = db.create({ date, title:'Test', category:'Example' });
  db.close();
  const reopened = openStore(path);
  try {
    assert.deepEqual(reopened.list(date), [task]);
    assert.equal(reopened.categories().length,4);
  } finally { reopened.close(); }
});

test('WebAssembly controls dates, filters, progress, completion and stars', () => {
  const bytes = readFileSync(new URL('../public/notebook.wasm',import.meta.url));
  let rows, progress, day, change;
  const { exports: book } = new WebAssembly.Instance(new WebAssembly.Module(bytes),{ ui:{
    load: n => { day = n; }, count: () => 3, category: i => i === 1 ? 2 : 1,
    done: i => i === 2, starred: i => i === 1, begin: () => { rows = []; },
    row: (i,g) => rows.push([i,g]), finish: (...args) => { progress = args; },
    write: (...args) => { change = args; }
  } });
  book.open(100);
  book.step(-1);
  assert.equal(day,99);
  book.render();
  assert.deepEqual(rows,[[0,1],[1,0],[2,2]]);
  assert.deepEqual(progress,[3,1,33]);
  book.filterBy(1);
  assert.deepEqual(progress,[2,1,50]);
  book.fold();
  assert.deepEqual(rows,[[0,1]]);
  book.filterBy(3);
  assert.deepEqual(progress,[0,0,0]);
  book.toggle(1,1);
  assert.deepEqual(change,[1,1,0]);
  book.toggle(1,0);
  assert.deepEqual(change,[1,0,1]);
});
