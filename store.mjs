import { DatabaseSync } from 'node:sqlite';

export class Invalid extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Invalid('Expected a JSON object.');
  return value;
}

function string(value, name, max, required = false) {
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > max || (required && !value.trim())) {
    throw new Invalid(name + ' must be ' + (required ? '1' : '0') + '–' + max + ' characters.');
  }
  return value.trim();
}

function flag(value, name) {
  if (typeof value !== 'boolean') throw new Invalid(name + ' must be true or false.');
  return Number(value);
}

export function day(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) throw new Invalid('Use a valid date (YYYY-MM-DD).');
  return value;
}

function linkList(input) {
  if ('url' in input && 'links' in input) throw new Invalid('Use url or links, not both.');
  if ('label' in input && !('url' in input)) throw new Invalid('Include url when supplying label.');
  if ('url' in input && !input.url) throw new Invalid('Use links: [] to clear links.');
  const links = input.links ?? (input.url ? [{ url: input.url, label: input.label }] : []);
  if (!Array.isArray(links) || links.length > 12) throw new Invalid('Add up to 12 links.');
  return links.map(item => {
    const obj = typeof item === 'string' ? { url: item } : object(item);
    const url = string(obj.url, 'Link', 4096, true);
    if (!/^(https?|slack):\/\/[^\s\\]+$/i.test(url) || !URL.canParse(url) || !new URL(url).hostname) {
      throw new Invalid('Links must start with https://, http:// or slack:// and have a valid address.');
    }
    const parsed = new URL(url);
    if (parsed.username || parsed.password) throw new Invalid('Remove credentials from the link.');
    return { url: parsed.href, label: string(obj.label ?? '', 'Link label', 60) };
  });
}

const colors = ['peach', 'mint', 'yellow', 'blue', 'pink', 'lilac'];
const icons = ['briefcase', 'user', 'bulb', 'bookmark', 'heart', 'coffee', 'book', 'tag'];
const deserialize = task => ({
  ...task, links: JSON.parse(task.links), done: !!task.done, starred: !!task.starred, sample: !!task.sample
});

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  db.exec([
    'CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, nameKey TEXT NOT NULL UNIQUE, color TEXT NOT NULL, icon TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, title TEXT NOT NULL, notes TEXT NOT NULL, links TEXT NOT NULL, categoryId INTEGER REFERENCES categories(id) ON DELETE SET NULL, starred INTEGER NOT NULL, done INTEGER NOT NULL, source TEXT, externalId TEXT, sample INTEGER NOT NULL DEFAULT 0, UNIQUE(source,externalId))',
    'CREATE INDEX IF NOT EXISTS tasks_date ON tasks(date)',
    'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY)'
  ].join(';'));
  const query = sql => db.prepare(sql);

  function write(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const categories = () => query('SELECT id,name,color,icon FROM categories ORDER BY id').all();
  const categoryByName = name => query('SELECT id FROM categories WHERE nameKey=?').get(name.toLowerCase());
  function saveCategory(input, id) {
    if (id) {
      const current = query('SELECT name,color,icon FROM categories WHERE id=?').get(id);
      if (!current) throw new Invalid('Category not found.',404);
      input = { ...current, ...input };
    }
    const name = string(input.name, 'Category', 30, true);
    const color = input.color ?? colors[categories().length % colors.length];
    const icon = input.icon ?? 'tag';
    if (!colors.includes(color) || !icons.includes(icon)) throw new Invalid('Choose a category color and icon.');
    const existing = categoryByName(name);
    if (existing && existing.id !== id) throw new Invalid('That category already exists.', 409);
    const args = [name, name.toLowerCase(), color, icon];
    if (id) {
      const result = query('UPDATE categories SET name=?, nameKey=?, color=?, icon=? WHERE id=?').run(...args, id);
      if (!result.changes) throw new Invalid('Category not found.', 404);
    } else {
      id = query('INSERT INTO categories(name,nameKey,color,icon) VALUES(?,?,?,?)').run(...args).lastInsertRowid;
    }
    return { id, name, color, icon };
  }

  if (!query("SELECT 1 FROM settings WHERE key='initialized'").get()) write(() => {
    saveCategory({ name: 'Work', color: 'peach', icon: 'briefcase' });
    saveCategory({ name: 'Personal', color: 'mint', icon: 'user' });
    saveCategory({ name: 'Ideas', color: 'yellow', icon: 'bulb' });
    query("INSERT INTO settings VALUES('initialized')").run();
  });

  function categoryId(input) {
    if (input.category != null) {
      const name = string(input.category, 'Category', 30, true);
      return (categoryByName(name) ?? saveCategory({ name })).id;
    }
    const id = input.categoryId ?? null;
    if (id !== null && (!Number.isSafeInteger(id) || !query('SELECT 1 FROM categories WHERE id=?').get(id))) {
      throw new Invalid('Category not found.');
    }
    return id;
  }

  function fields(input) {
    return [day(input.date), string(input.title, 'Task', 500, true),
      string(input.notes ?? '', 'Notes', 10000), JSON.stringify(linkList(input)),
      categoryId(input), flag(input.starred ?? false, 'starred'), flag(input.done ?? false, 'done')];
  }
  function get(id) {
    const row = query('SELECT * FROM tasks WHERE id=?').get(id);
    if (!row) throw new Invalid('Task not found.', 404);
    return deserialize(row);
  }
  function add(input, sample = false) {
    const source = input.source == null ? null : string(input.source, 'Source', 80, true);
    const externalId = input.externalId == null ? null : string(input.externalId, 'External ID', 256, true);
    if (externalId && !source) throw new Invalid('Include source when using externalId.');
    if (externalId) {
      const match = query('SELECT id FROM tasks WHERE source=? AND externalId=?').get(source, externalId);
      if (match) return { created: false, task: get(match.id) };
    }
    const result = query('INSERT INTO tasks(date,title,notes,links,categoryId,starred,done,source,externalId,sample) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(...fields(input), source, externalId, Number(sample));
    return { created: true, task: get(result.lastInsertRowid) };
  }

  return {
    categories, get, close: () => db.close(),
    list: date => query('SELECT * FROM tasks WHERE date=? ORDER BY id').all(day(date)).map(deserialize),
    search(term) {
      const q = string(term, 'Search', 200, true).toLowerCase();
      const results = [];
      for (const item of query('SELECT t.*,c.name FROM tasks t LEFT JOIN categories c ON t.categoryId=c.id ORDER BY t.date DESC,t.id').iterate()) {
        if ([item.title, item.notes, item.links, item.name, item.source].some(value => value?.toLowerCase().includes(q))) {
          delete item.name;
          results.push(deserialize(item));
          if (results.length === 100) break;
        }
      }
      return results;
    },
    create: input => write(() => add(input)),
    batch: input => write(() => {
      if (!Array.isArray(input.tasks) || !input.tasks.length || input.tasks.length > 200) {
        throw new Invalid('Send 1–200 tasks per import.');
      }
      const results = input.tasks.map(item => add({ date: input.date, source: input.source, ...object(item) }));
      return { created: results.filter(r => r.created).length, tasks: results.map(r => r.task) };
    }),
    patch: (id, input) => write(() => {
      const task = get(id);
      const merged = { ...task, ...input };
      if ('url' in input && !('links' in input)) delete merged.links;
      const keepSample = task.sample && Object.keys(input).every(k => k === 'starred' || k === 'done');
      query('UPDATE tasks SET date=?,title=?,notes=?,links=?,categoryId=?,starred=?,done=?,sample=? WHERE id=?')
        .run(...fields(merged), Number(keepSample), id);
      return get(id);
    }),
    remove(id) {
      if (!query('DELETE FROM tasks WHERE id=?').run(id).changes) throw new Invalid('Task not found.', 404);
    },
    saveCategory,
    removeCategory(id) {
      if (!query('DELETE FROM categories WHERE id=?').run(id).changes) throw new Invalid('Category not found.', 404);
    },
    welcome: date => write(() => {
      if (!query("INSERT OR IGNORE INTO settings VALUES('welcomed')").run().changes) return;
      if (query('SELECT 1 FROM tasks LIMIT 1').get()) return;
      add({ date, title: 'Review open pull requests', category: 'Work', url: 'https://github.com/pulls', starred: true }, true);
      add({ date, title: 'Follow up with the design team', category: 'Work', url: 'https://app.slack.com/' }, true);
      add({ date, title: 'Pick up groceries', category: 'Personal' }, true);
      add({ date, title: 'Sketch ideas for the new homepage', category: 'Ideas' }, true);
      add({ date, title: 'Go for a morning walk', category: 'Personal', done: true }, true);
      add({ date, title: 'Plan the week ahead', category: 'Work', done: true }, true);
    }),
    clearSamples: () => query('DELETE FROM tasks WHERE sample=1').run().changes
  };
}
