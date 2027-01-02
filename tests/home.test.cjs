/* Renders the real home view (assets/app.js) on a tiny DOM stub and reads the "โจทย์" box. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const L = require('../assets/logic.js');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'assets', f), 'utf8');

function reqBox(reqs) {
  const els = {};
  const el = s => els[s] = els[s] || { innerHTML: '', addEventListener() {}, contains: () => false, querySelector: () => null };
  const saved = { 'caseos.v1': JSON.stringify({ ...L.defaultState(), reqs }) };
  const store = { getItem: k => saved[k] || null, setItem() {} };
  const win = {
    localStorage: store, sessionStorage: store, location: { hash: '', protocol: 'file:' }, navigator: {}, scrollY: 0,
    addEventListener() {}, scrollTo() {}, setTimeout, clearTimeout,
    document: { querySelector: el, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, activeElement: null }
  };
  win.window = win; win.self = win;
  vm.createContext(win);
  ['logic.js', 'data.js', 'app.js'].forEach(f => vm.runInContext(src(f), win, { filename: f }));
  const m = /<a class="stat ([^"]*)" href="#\/reqs"><span class="stat-t">โจทย์<\/span><span class="stat-n">([^<]*)<\/span><span class="stat-s">([^<]*)<\/span>/.exec(els['#main'].innerHTML);
  assert.ok(m, 'requirements box is on the home page');
  return { cls: m[1], n: m[2], sub: m[3], todo: (/<ul class="todo">([\s\S]*?)<\/ul>/.exec(els['#main'].innerHTML) || ['', ''])[1] };
}
const req = (slides, status, i) => ({ id: 'r' + i, text: 'x', src: '', type: 'q', slides, owner: '', status });
const home = (...rows) => reqBox(rows.map((r, i) => req(r[0], r[1], i)));
const box = (...rows) => { const { todo, ...b } = home(...rows); return b; };

test('home: slides linked but still draft is a warning, not "ตอบครบ"', () => {
  assert.deepEqual(box(['3', 'draft']), { cls: 'warn', n: '0/1', sub: '1 ยังเป็นร่าง' });
  assert.deepEqual(box(['3', 'done'], ['4', 'draft'], ['5-6', 'draft']), { cls: 'warn', n: '1/3', sub: '2 ยังเป็นร่าง' });
});
test('home: "ตอบครบ" only when every requirement is done', () => {
  assert.deepEqual(box(['3', 'done'], ['4', 'done']), { cls: '', n: '2/2', sub: 'ตอบครบ' });
});
test('home: missing slides and no requirements show as before', () => {
  assert.deepEqual(box(['', 'draft'], ['3', 'draft'], ['4', 'done']), { cls: 'warn', n: '1/3', sub: '1 ยังไม่ตอบ' });
  assert.deepEqual(box(['', 'done']), { cls: 'warn', n: '0/1', sub: '1 ยังไม่ตอบ' });
  assert.deepEqual(box(), { cls: '', n: '–', sub: 'ยังไม่ได้ใส่' });
});
test('home: the to-do card lists drafts too, and agrees with the box', () => {
  assert.match(home(['3', 'draft'], ['4', 'done']).todo, /โจทย์ 1 ข้อยังเป็นร่าง/);
  const both = home(['', 'draft'], ['3', 'draft']).todo;
  assert.match(both, /โจทย์ 1 ข้อยังไม่มีสไลด์ตอบ/); assert.match(both, /โจทย์ 1 ข้อยังเป็นร่าง/);
  assert.doesNotMatch(home(['3', 'done']).todo, /โจทย์/);
});
