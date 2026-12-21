import { icon } from './icons.js';

const $ = selector => document.querySelector(selector);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
function button(label, symbol, action, cls = 'icon-btn') {
  const btn = el('button', cls);
  btn.type = 'button';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  if (symbol) btn.append(icon(symbol));
  btn.onclick = action;
  return btn;
}
function icons() {
  for (const node of document.querySelectorAll('[data-icon]')) node.replaceWith(icon(node.dataset.icon));
}
icons();
const iso = n => new Date(n * 86400000).toISOString().slice(0, 10);
const dayNumber = s => Math.floor(Date.parse(s) / 86400000);
function today() {
  const d = new Date();
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}
function dateText(n, format = {weekday:'long', month:'long', day:'numeric'}) {
  return new Date(n * 86400000).toLocaleDateString('en-US', { ...format, timeZone:'UTC' });
}

let book, current = today(), selected = 0, tasks = [], categories = [], folded = false;
let loading = false, saving = false, offline = false, generation = 0, lastDay = today();
let groups, snapshot = '', noticeTimer, installPrompt;
const modal = $('#modal');
const quick = $('#title');
const stash = 'daybook-cache-';
function notice(message) {
  clearTimeout(noticeTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  noticeTimer = setTimeout(() => { $('#toast').hidden = true; }, 3700);
}
async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method, cache:'no-store', signal: AbortSignal.timeout(8000),
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Request failed.');
  return value;
}
function status() {
  const bar = $('#status');
  const message = saving ? 'Saving…' : loading ? 'Opening notebook…' :
    offline ? 'Offline · Read only' : 'All changes saved';
  bar.replaceChildren(icon(offline ? 'book' : 'cloud'), message);
  for (const input of [quick, $('#add'), $('#attach'), $('#samples')]) input.disabled = offline || loading || saving;
}
function cache(date, value) {
  try {
    const list = JSON.parse(localStorage.getItem('daybook-recent') || '[]').filter(d => d !== date);
    localStorage.setItem(stash + date, JSON.stringify(value));
    list.unshift(date);
    if (list.length > 14) localStorage.removeItem(stash + list.pop());
    localStorage.setItem('daybook-recent', JSON.stringify(list));
  } catch { /* Storage may be unavailable in private browsing. */ }
}
async function refresh(n = current, quiet = false) {
  const request = ++generation;
  current = n;
  const date = iso(n);
  if (!quiet) { loading = true; status(); }
  let data;
  try {
    data = await api('day?date=' + date);
    if (request !== generation) return;
    if (quiet && !offline && JSON.stringify(data) === snapshot) return;
    cache(date, data);
    offline = false;
  } catch {
    if (request !== generation) return;
    offline = true;
    try { data = JSON.parse(localStorage.getItem(stash + date)); } catch {}
  }
  loading = false;
  snapshot = JSON.stringify(data);
  tasks = data?.tasks || [];
  categories = data?.categories || categories;
  if (selected && !categories.some(c => c.id === selected)) book.filterBy(0);
  else book.render();
  status();
}
async function save(path, method, data, after) {
  if (saving || loading) return;
  if (offline) { notice('Reconnect to Daybook to make changes.'); return; }
  saving = true;
  ++generation;
  status();
  const send = modal.querySelector('[type=submit]');
  if (send) send.disabled = true;
  try {
    const result = await api(path, method, data);
    modal.close();
    await refresh(current);
    after?.(result);
  } catch (error) {
    const text = error instanceof TypeError ? 'Can’t reach Daybook. Try again.' : error.message;
    if (modal.open && $('#problem')) $('#problem').textContent = text;
    else notice(text);
  } finally {
    saving = false;
    if (send) send.disabled = false;
    status();
  }
}

// URLs in titles or notes are turned into real links without rendering user HTML.
function extras(task) {
  const links = [...task.links];
  const pattern = /\[([^\]\n]+)\]\(((?:https?|slack):\/\/[^\s]+?)\)|(?:https?|slack):\/\/[^\s<>"]+/gi;
  const scan = (text, remove) => text.replace(pattern, (match, label, raw) => {
    const url = raw || match.replace(/[.,;!?]+$/, '');
    if (!URL.canParse(url)) return match;
    const parsed = new URL(url);
    if (!parsed.hostname || parsed.username || parsed.password) return match;
    if (!links.some(l => l.url === parsed.href)) links.push({ url: parsed.href, label });
    return remove ? '' : match;
  });
  const title = scan(task.title, true).trim() || 'Open link';
  scan(task.notes);
  return { title, links };
}
function badge(link) {
  const url = new URL(link.url);
  const host = url.hostname.replace(/^www\./, '');
  const github = /(^|\.)github\.com$/.test(host);
  const slack = /(^|\.)slack\.com$/.test(host) || url.protocol === 'slack:';
  const name = link.label || (github ? 'GitHub' : slack ? 'Slack' : host);
  const a = el('a', 'link-badge');
  a.href = url.href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = url.href;
  a.append(icon(github ? 'github' : slack ? 'slack' : 'link'), el('span', '', name), icon('external'));
  return a;
}

function taskRow(index) {
  const task = tasks[index];
  const { title, links } = extras(task);
  const row = el('div', task.done ? 'task checked' : 'task');
  const toggle = button((task.done ? 'Reopen ' : 'Complete ') + title, 'check', () => book.toggle(index, 0), 'checkbox');
  toggle.setAttribute('role', 'checkbox');
  toggle.setAttribute('aria-checked', task.done);
  const content = el('div', 'task-content');
  const open = button('Edit ' + title, null, () => taskEditor(task), 'task-title');
  open.textContent = title;
  if (task.notes) open.append(icon('note'));
  content.append(open);
  if (links.length) {
    const list = el('div', 'task-links');
    list.append(...links.map(badge));
    content.append(list);
  }
  const side = el('div', 'task-side');
  const category = categories.find(c => c.id === task.categoryId);
  if (category) {
    const tag = el('span', 'tag', category.name);
    tag.style.setProperty('--color', 'var(--' + category.color + ')');
    tag.title = category.name;
    side.append(tag);
  }
  const star = button(task.starred ? 'Unstar task' : 'Star task', 'star', () => book.toggle(index, 1), 'icon-btn favorite');
  star.setAttribute('aria-pressed', task.starred);
  side.append(star, button('Task options', 'more', () => taskEditor(task)));
  row.append(toggle, content, side);
  return row;
}
function showTabs() {
  const nav = $('#tabs');
  const scroll = nav.scrollLeft;
  nav.replaceChildren();
  for (const cat of [{ id:0, icon:'all', color:'lavender', name:'All tasks' }, ...categories]) {
    const tab = button(cat.name, cat.icon, () => book.filterBy(cat.id), 'tab');
    tab.setAttribute('aria-pressed', selected === cat.id);
    tab.style.setProperty('--color', 'var(--' + cat.color + ')');
    tab.append(el('span', '', cat.name));
    nav.append(tab);
  }
  const create = button('New category', 'plus', () => categoryEditor(), 'tab create');
  create.append(el('span', '', 'Category'));
  nav.append(create);
  nav.scrollLeft = scroll;
  document.querySelector('.paper').style.setProperty('--tabs-height', (nav.scrollHeight + 110) + 'px');
}
function begin(n, filter, hidden) {
  selected = filter;
  folded = !!hidden;
  groups = [0, 1, 2].map(() => document.createDocumentFragment());
  const offset = n - today();
  const label = offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : offset === 1 ? 'Tomorrow' :
    dateText(n, {weekday:'long'});
  $('#heading').textContent = label;
  $('.sun').toggleAttribute('hidden', !!offset);
  $('#date-label').textContent = dateText(n, {
    ...(Math.abs(offset) <= 1 ? { weekday: 'long' } : {}), month:'long', day:'numeric',
    ...(iso(n).slice(0,4) !== iso(today()).slice(0,4) ? {year:'numeric'} : {})
  });
  $('#today').hidden = !offset;
  $('#previous').disabled = n === -354285;
  $('#next').disabled = n === 2932896;
  showTabs();
}
function finish(total, complete, percent) {
  $('#open-tasks').replaceChildren(groups[0], groups[1]);
  $('#completed-tasks').replaceChildren(groups[2]);
  $('#fraction').textContent = complete + ' of ' + total + ' completed';
  $('#fill').style.width = percent + '%';
  $('.track').setAttribute('aria-valuenow', percent);
  $('#fold').hidden = !complete;
  $('#fold').setAttribute('aria-expanded', !folded);
  $('#fold span').textContent = 'Completed (' + complete + ')';
  $('#samples').hidden = !tasks.some(t => t.sample);
  $('#empty').hidden = !!total;
  $('#empty').replaceChildren(el('strong', '', offline && !snapshot ? 'Day unavailable' : 'A fresh page'),
    offline ? 'Reconnect to view and edit your tasks.' :
    selected ? 'Add a task above to start this category.' : 'Add your first task above or send one through the API.');
}
const ui = {
  load: n => { void refresh(n); }, begin, finish,
  count: () => tasks.length, category: i => tasks[i].categoryId ?? 0,
  done: i => tasks[i].done, starred: i => tasks[i].starred,
  row: (i, group) => groups[group].append(taskRow(i)),
  write: (i, star, value) => {
    void save('tasks/' + tasks[i].id, 'PATCH', { [star ? 'starred' : 'done']: !!value });
  }
};

$('#capture').onsubmit = event => {
  event.preventDefault();
  const title = quick.value.trim();
  if (!title) { quick.focus(); return; }
  save('tasks', 'POST', { title, date: iso(current), categoryId: selected || null }, () => {
    quick.value = '';
    queueMicrotask(() => quick.focus());
  });
};
$('#previous').onclick = () => book.step(-1);
$('#next').onclick = () => book.step(1);
$('#today').onclick = () => book.open(today());
$('#fold').onclick = () => book.fold();
$('#attach').onclick = () => taskEditor();
$('#samples').onclick = () => save('samples', 'DELETE', undefined, () => notice('Sample tasks cleared.'));
$('#settings').onclick = () => settings();
$('#search').onclick = () => search();
$('#calendar').onclick = () => calendar();

new ResizeObserver(([entry]) => {
  const count = Math.max(6, Math.round(entry.contentRect.height / 53));
  if (count !== entry.target.childElementCount) {
    entry.target.replaceChildren(...Array.from({ length: count }, () => el('div', 'ring')));
  }
}).observe($('.binding'));

function dialog(title, html) {
  modal.innerHTML = '<div class="dialog-top"><h2 id="dialog-title"></h2><button class="icon-btn" aria-label="Close" id="close"><i data-icon="close"></i></button></div>' +
    html + '<p role="alert" id="problem"></p>';
  $('#dialog-title').textContent = title;
  $('#close').onclick = () => modal.close();
  icons();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
modal.addEventListener('click', event => {
  if (event.target === modal) {
    const r = modal.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) modal.close();
  }
});
function confirmDelete(btn, action) {
  btn.onclick = () => {
    if (btn.dataset.confirm) action();
    else {
      btn.dataset.confirm = 'yes';
      btn.textContent = 'Confirm delete';
      setTimeout(() => { btn.textContent = 'Delete'; delete btn.dataset.confirm; }, 4000);
    }
  };
}
function linkField(link = {}) {
  const row = el('div', 'link-field');
  row.innerHTML = '<input aria-label="Link URL" placeholder="https://..." maxlength="4096"><input aria-label="Link label" placeholder="Label" maxlength="60">';
  const [url, label] = row.querySelectorAll('input');
  url.value = link.url || '';
  label.value = link.label || '';
  row.append(button('Remove link', 'close', () => row.remove()));
  $('#links').append(row);
  return url;
}
function taskEditor(task) {
  dialog(task ? 'Edit task' : 'New task',
    '<form id="task-form" class="editor">' +
    '<label>Task<input required maxlength="500" id="edit-title" placeholder="What needs doing?"></label>' +
    '<div class="split"><label>Date<input type="date" id="edit-date" required min="1000-01-01" max="9999-12-31"></label>' +
    '<label>Category<select id="edit-category"></select></label></div>' +
    '<div><div class="field-title">Links</div><div id="links"></div><button type="button" class="text-button" id="another"><i data-icon="plus"></i>Add link</button></div>' +
    '<label>Notes<textarea id="notes" rows="3" maxlength="10000" placeholder="Add details or paste links…"></textarea></label>' +
    '<div id="source"></div><div class="actions"><button type="button" class="danger" id="delete">Delete</button>' +
    '<button class="primary" type="submit">Save task</button></div></form>');
  $('#edit-title').value = task?.title ?? quick.value;
  $('#edit-date').value = task?.date ?? iso(current);
  $('#notes').value = task?.notes ?? '';
  $('#source').hidden = !task?.source;
  if (task?.source) $('#source').textContent = 'Added by ' + task.source;
  const select = $('#edit-category');
  select.add(new Option('No category', ''));
  for (const cat of categories) select.add(new Option(cat.name, cat.id));
  select.value = (task ? task.categoryId : selected) || '';
  for (const link of task?.links || []) linkField(link);
  if (!task?.links.length) linkField();
  $('#another').onclick = () => linkField().focus();
  $('#delete').hidden = !task;
  if (task) confirmDelete($('#delete'), () => save('tasks/' + task.id, 'DELETE'));
  $('#task-form').onsubmit = e => {
    e.preventDefault();
    const links = [...document.querySelectorAll('.link-field')].map(row => {
      const [url, label] = row.querySelectorAll('input');
      return { url: url.value.trim(), label: label.value.trim() };
    }).filter(link => link.url || link.label);
    const data = { title: $('#edit-title').value, date: $('#edit-date').value,
      categoryId: Number(select.value) || null, links, notes: $('#notes').value };
    save(task ? 'tasks/' + task.id : 'tasks', task ? 'PATCH' : 'POST', data, () => {
      if (!task) quick.value = '';
      if (data.date !== iso(current)) notice('Saved for ' + dateText(dayNumber(data.date)) + '.');
      else if (selected && data.categoryId !== selected) book.filterBy(0);
    });
  };
  (!task ? $('#links input') : $('#edit-title')).focus();
}


function categoryEditor(cat) {
  dialog(cat ? 'Edit category' : 'New category',
    '<form id="cat-form" class="editor">' +
    '<label>Name<input required id="cat-name" maxlength="30" placeholder="Category name"></label>' +
    '<div><div class="field-title">Color</div><div id="colors" class="choices"></div></div>' +
    '<div><div class="field-title">Icon</div><div id="symbols" class="choices"></div></div>' +
    '<p id="retain">Deleting a category keeps its tasks under All tasks.</p>' +
    '<div class="actions"><button type="button" class="danger" id="delete">Delete</button><button type="submit" class="primary">Save category</button></div></form>');
  $('#cat-name').value = cat?.name || '';
  $('#retain').hidden = $('#delete').hidden = !cat;
  function choices(parent, options, active, colors) {
    for (const key of options) {
      const item = button(key, colors ? 'check' : key, () => {
        for (const b of parent.children) b.setAttribute('aria-pressed', b === item);
      });
      item.dataset.value = key;
      item.setAttribute('aria-pressed', active === key);
      if (colors) item.style.background = 'var(--' + key + ')';
      parent.append(item);
    }
    return () => parent.querySelector('[aria-pressed=true]').dataset.value;
  }
  const color = choices($('#colors'), ['peach','mint','yellow','blue','pink','lilac'], cat?.color || 'blue', true);
  const symbol = choices($('#symbols'), ['briefcase','user','bulb','bookmark','heart','coffee','book','tag'], cat?.icon || 'tag');
  if (cat) confirmDelete($('#delete'), () => save('categories/' + cat.id, 'DELETE'));
  $('#cat-form').onsubmit = e => {
    e.preventDefault();
    save(cat ? 'categories/' + cat.id : 'categories', cat ? 'PATCH' : 'POST',
      { name: $('#cat-name').value, icon: symbol(), color: color() }, result => {
        if (!cat) book.filterBy(result.id);
      });
  };
  $('#cat-name').focus();
}

function calendar() {
  dialog('Choose a date', '<div class="month-nav"></div><div class="month"></div><div class="actions"><button id="jump" class="outline">Today</button><input id="jump-date" aria-label="Go to date" min="1000-01-01" max="9999-12-31" type="date"></div>');
  let d = new Date(current * 86400000);
  const go = day => { modal.close(); book.open(day); };
  $('#jump').onclick = () => go(today());
  $('#jump-date').value = iso(current);
  $('#jump-date').onchange = e => { if (e.target.value && e.target.validity.valid) go(dayNumber(e.target.value)); };
  function draw() {
    const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 86400000;
    const move = delta => { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + delta); draw(); };
    const previous = button('Previous month', 'left', () => move(-1));
    const next = button('Next month', 'right', () => move(1));
    previous.disabled = first === -354285;
    next.disabled = first >= 2932866;
    $('.month-nav').replaceChildren(previous, el('strong', '', dateText(first, { month:'long',year:'numeric' })), next);
    const days = $('.month');
    days.replaceChildren(...['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(s => el('span', '', s)));
    const start = first - new Date(first * 86400000).getUTCDay();
    for (let n = start; n < start + 42; n++) {
      const date = new Date(n * 86400000);
      const btn = button(dateText(n), null, () => go(n));
      btn.disabled = n < -354285 || n > 2932896;
      btn.textContent = date.getUTCDate();
      btn.classList.toggle('outside', d.getUTCMonth() !== date.getUTCMonth());
      btn.classList.toggle('chosen', n === current);
      btn.classList.toggle('now', n === today());
      days.append(btn);
    }
  }
  draw();
}

function search() {
  dialog('Search tasks', '<input type="search" id="query" aria-label="Search all days" placeholder="Search all days…" maxlength="200"><div id="results"></div>');
  const query = $('#query'), target = $('#results');
  query.focus();
  target.textContent = 'Search by task, note, link, source or category.';
  let timer;
  query.oninput = () => {
    clearTimeout(timer);
    const term = query.value.trim();
    target.textContent = term ? 'Searching…' : 'Search across all days.';
    if (!term) return;
    timer = setTimeout(async () => {
      try {
        const results = await api('search?q=' + encodeURIComponent(term));
        if (query.value.trim() !== term) return;
        target.textContent = results.length ? '' : 'No matching tasks.';
        for (const task of results) {
          const btn = button(task.title, task.done ? 'check' : 'note', () => {
            modal.close();
            book.filterBy(0);
            book.open(dayNumber(task.date));
            taskEditor(task);
          }, 'result');
          btn.append(el('span', '', task.title), el('small', '', task.date));
          target.append(btn);
        }
      } catch { target.textContent = 'Search is unavailable. Check the connection to Daybook.'; }
    }, 180);
  };
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});
function settings() {
  dialog('Settings', '<div class="settings"><h3>Categories</h3><div id="manage"></div>' +
    '<button class="text-button" id="new-cat"><i data-icon="plus"></i>New category</button>' +
    '<h3>Desktop app</h3><p id="install-help"></p><button class="outline" id="install" hidden><i data-icon="download"></i>Install Daybook</button>' +
    '<h3>Connect other apps</h3><p>Send a JSON list to this local endpoint. Reusing a source and external ID skips existing tasks.</p>' +
    '<code id="endpoint"></code><details><summary>Example request</summary><pre id="example"></pre></details>' +
    '<a href="/openapi.json" target="_blank" rel="noopener">OpenAPI specification</a>' +
    '<p>AI agents can use Streamable HTTP with the add_task and import_tasks tools.</p><code id="mcp-address"></code>' +
    '<p>Daybook stores tasks on this computer and keeps the last 14 opened days in this browser for offline reading.</p></div>');
  for (const cat of categories) {
    const edit = button('Edit ' + cat.name, cat.icon, () => categoryEditor(cat), 'result');
    edit.append(el('span', '', cat.name), icon('edit'));
    $('#manage').append(edit);
  }
  $('#new-cat').onclick = () => categoryEditor();
  $('#endpoint').textContent = 'POST ' + location.origin + '/api/import';
  $('#mcp-address').textContent = location.origin + '/mcp';
  $('#example').textContent = JSON.stringify({ source:'ExamplePlanner', date: iso(current), tasks: [
    { externalId: 'review-' + iso(current), title:'Review pull requests', category:'Work', url:'https://github.com/pulls' }
  ] }, null, 2);
  if (window.matchMedia('(display-mode: standalone)').matches) {
    $('#install-help').textContent = 'Daybook is open in its own window.';
  } else if (installPrompt) {
    $('#install-help').hidden = true;
    $('#install').hidden = false;
    $('#install').onclick = async () => {
      await installPrompt.prompt();
      installPrompt = null;
      modal.close();
    };
  } else {
    $('#install-help').textContent = 'Open Daybook in Chrome or Edge and use the install option in the browser menu, if available.';
  }
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!modal.open) search();
  }
});
function sync() {
  if (!book || document.hidden || loading || saving || modal.open) return;
  const now = today();
  if (current === lastDay && now !== lastDay && !quick.value) book.open(now);
  else refresh(current, true);
  lastDay = now;
}
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const { instance } = await WebAssembly.instantiateStreaming(fetch('/notebook.wasm'), { ui });
  book = instance.exports;
  try { await api('welcome', 'POST', { date: iso(today()) }); } catch { /* Offline cached days remain readable. */ }
  book.open(today());
  setInterval(sync, 12000);
  window.addEventListener('focus', sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', sync);
}
start().catch(() => { $('#status').textContent = 'Could not open Daybook. Reload to try again.'; });
