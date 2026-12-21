import { createRequire } from 'node:module';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { app } from '../server.mjs';

// Optional test using an existing Playwright installation and browser.
const { chromium } = createRequire(import.meta.url)(process.env.DAYBOOK_PLAYWRIGHT || 'playwright-core');
const browser = await chromium.launch({ headless:true });
const server = app(':memory:');
server.listen(0, '127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:' + server.address().port;
try {
  const context = await browser.newContext({ viewport:{width:1280,height:800} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const $ = s => page.locator(s);
  const click = s => $(s).first().click();
  const wait = s => $(s).first().waitFor();
  const saved = () => wait('#status:has-text("All changes saved")');
  await page.goto(base);
  await saved();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors,[]);
  assert.equal(await $('.task').count(),6);
  assert.equal(await $('a:has-text("GitHub")').getAttribute('href'),'https://github.com/pulls');
  assert.equal(await $('a:has-text("Slack")').getAttribute('target'),'_blank');
  console.log('PASS · installability, service worker, and sample link targets');

  await click('#samples');
  await wait('#empty');
  await click('.tab.create');
  await $('#cat-name').fill('Reading');
  await click('#cat-form .primary');
  await wait('.tab[aria-pressed=true]:has-text("Reading")');
  await $('#title').fill('Read [article](https://example.com/page)');
  await $('#title').press('Enter');
  await wait('a:has-text("article")');
  assert.equal(await $('.tag').innerText(),'Reading');
  assert.equal(await $('.link-badge').getAttribute('href'),'https://example.com/page');
  await click('.favorite');
  await wait('.favorite[aria-pressed=true]');
  await click('.checkbox');
  await wait('.checked');
  await click('#fold');
  assert.equal(await $('.task').count(),0);
  await click('#fold');
  await click('.checkbox');
  await wait('.task:not(.checked)');
  await click('.task-title');
  await $('#edit-title').fill('Revised');
  await $('#links input').first().fill('https://github.com/example/project');
  await $('#notes').fill('https://example.slack.com/archives/example');
  await click('#task-form .primary');
  await wait('.task-title:has-text("Revised")');
  assert.equal(await $('.link-badge').count(),2);
  await page.reload();
  await saved();
  assert.equal(await $('.task').count(),1);
  console.log('PASS · clear samples, category, quick add, star, check, fold, edit links, reload');

  await click('#next');
  await wait('h1:has-text("Tomorrow")');
  await wait('#empty');
  await click('#calendar');
  await click('#jump');
  await wait('h1:has-text("Today")');
  await click('#settings');
  await click('button[aria-label="Edit Reading"]');
  await $('#cat-name').fill('Docs');
  await click('.editor .primary');
  await wait('.tag:has-text("Docs")');
  await page.keyboard.press('Control+k');
  await $('#query').fill('Revised');
  await click('.result');
  await wait('#edit-title');
  await page.keyboard.press('Escape');
  await saved();
  console.log('PASS · date navigation, calendar, category edit, and global search');

  const today = await page.evaluate(() => {
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0,10);
  });
  const incoming = await fetch(base + '/api/import',{method:'POST',headers:{'Content-Type':'application/json'},
    body: JSON.stringify({date:today, source:'Test', tasks:[{ title:'Incoming', category:'Docs', externalId:'demo' }]})});
  assert.equal(incoming.status,200);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await wait('.task-title:has-text("Incoming")');
  for (const width of [1440,1024,880,390,320]) {
    await page.setViewportSize({width,height:800});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,'Overflow at ' + width);
  }
  await click('.task-title:has-text("Incoming")');
  await click('#delete');
  await click('#delete');
  await $('.task-title:has-text("Incoming")').waitFor({state:'detached'});
  await saved();
  console.log('PASS · live API input, five viewport widths, and mobile deletion');

  await context.setOffline(true);
  await page.reload();
  await wait('#status:has-text("Offline")');
  assert.equal(await $('.task').count(),1);
  assert.ok(await $('#add').isDisabled());
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await saved();
  assert.deepEqual(errors,[]);
  console.log('PASS · offline restart, read-only cache, reconnect, and browser errors');
} finally {
  await browser.close();
  server.close();
}
