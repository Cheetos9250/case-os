const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../assets/logic.js');

test('parseSlides handles lists, ranges, junk', () => {
  assert.deepEqual(L.parseSlides('3, 7-9, 12'), [3, 7, 8, 9, 12]);
  assert.deepEqual(L.parseSlides('9-7 abc 3 3'), [3, 7, 8, 9]);
  assert.deepEqual(L.parseSlides(''), []);
  assert.deepEqual(L.parseSlides('B3'), []);
});
test('splitRequirements strips bullets and numbers', () => {
  assert.deepEqual(L.splitRequirements('1. กขก\n- ขขข\n• คคค\n\n(2) งงง\n  '), ['กขก', 'ขขข', 'คคค', 'งงง']);
});
test('compareNum: KHC cases', () => {
  assert.equal(L.compareNum('2.2', '2.2'), 'ok');
  assert.equal(L.compareNum('2.2', '2.0'), 'bad');
  assert.equal(L.compareNum('2.2 ล้าน', '2.2 ล้านบาท'), 'ok');
  assert.equal(L.compareNum('26.4', '26.4M'), 'unit');
  assert.equal(L.compareNum('11.4%', '11.4 %'), 'ok');
  assert.equal(L.compareNum('100', '100.4'), 'round');
  assert.equal(L.compareNum('abc', '1'), 'empty');
  assert.equal(L.compareNum('1', ''), 'empty');
});
test('sumCheck catches 2.8 vs 3.0 and 100%', () => {
  const r = L.sumCheck('2.0 0.3 0.2 0.3', '3.0');
  assert.equal(r.ok, false); assert.equal(r.diff, -0.2);
  assert.equal(L.sumCheck('73.3, 10, 6.7, 10', '').ok, true);
  assert.equal(L.sumCheck('', ''), null);
});
test('numSummary counts', () => {
  const s = L.numSummary([{ value: '2.2', uses: [{ shown: '2.0' }, { shown: '2.2' }] }, { value: '5', uses: [] }]);
  assert.equal(s.bad, 1); assert.equal(s.unused, 1); assert.equal(s.uses, 2);
});
test('req state: no slide = open, even if marked done', () => {
  assert.equal(L.reqState({ slides: '', status: 'done' }), 'open');
  assert.equal(L.reqState({ slides: '3', status: 'draft' }), 'draft');
  assert.equal(L.reqState({ slides: '3', status: 'done' }), 'done');
});
test('criteriaCheck flags missing slides and short pages', () => {
  const c = L.criteriaCheck([{ weight: 85, pages: 18, slides: '2-10' }, { weight: 15, pages: 0, slides: '' }]);
  assert.equal(c.weightOk, true);
  assert.ok(c.flags[1].includes('no-slides'));
  assert.ok(c.flags[1].includes('few-pages'));
});
test('dates: countdown and schedule', () => {
  const from = new Date(2027, 0, 1);
  assert.equal(L.daysUntil('2027-01-15', from), 14);
  assert.equal(L.daysUntil('', from), null);
  assert.equal(L.phaseSchedule('2027-01-15', ''), null);
  assert.equal(L.phaseSchedule('2027-02-01', '2027-01-15'), null);
  const s = L.phaseSchedule('2027-01-15', '2027-02-03'); // 20 days
  assert.equal(s[1].start.getDate(), 15);
  assert.equal(s[7].end.getDate(), 3);
  assert.ok(s[2].start > s[1].end && s[3].start > s[2].end && s[5].start > s[3].end && s[7].start > s[6].end);
  assert.equal(+s[4].start, +s[3].start); assert.equal(+s[4].end, +s[5].end);
  assert.equal(L.currentPhase(s, new Date(2027, 0, 15)), 1);
  assert.equal(L.currentPhase(s, new Date(2027, 2, 1)), null);
});
test('migrate keeps data and fills gaps; garbage gives defaults', () => {
  const m = L.migrate({ v: 1, reqs: [{ id: 'a', text: 'x' }], nums: [{ id: 'n' }], team: [1] });
  assert.equal(m.reqs.length, 1); assert.deepEqual(m.nums[0].uses, []); assert.equal(m.team.length, 5);
  assert.equal(L.migrate(null).name, 'CMCC 2027');
  assert.equal(L.migrate('x').dates.release, '2027-01-15');
});
test('migrate drops non-object rows from a damaged backup', () => {
  const m = L.migrate({ v: 1, reqs: [null, { id: 'a' }], nums: [{ id: 'n', uses: [null] }], qa: ['x'], team: [null, null, null, null, null] });
  assert.equal(m.reqs.length, 1); assert.deepEqual(m.nums[0].uses, []); assert.deepEqual(m.qa, []); assert.equal(m.team[0].role, 'Lead / Storyline');
});
test('validateImport accepts own export, rejects others', () => {
  const s = L.defaultState(); s.reqs.push({ id: 'a', text: 't', slides: '', status: 'draft', type: 'q' });
  const ok = L.validateImport(JSON.parse(JSON.stringify({ app: 'case-os', data: s })));
  assert.equal(ok.ok, true); assert.equal(ok.counts.reqs, 1);
  assert.equal(L.validateImport({ foo: 1 }).ok, false);
  assert.equal(L.validateImport([]).ok, false);
  assert.equal(L.validateImport({ app: 'case-os', data: { v: 2 } }).ok, false);
  assert.equal(L.validateImport({ app: 'case-os', data: { v: 1, reqs: 'no' } }).ok, false);
});
test('migrate replaces ids that carry markup and keeps normal ones', () => {
  const bad = '"><img src=x onerror=alert(1)>', rows = () => [{ id: 'ab12-x' }, { id: bad }, {}, { id: 7 }, { id: [bad] }];
  const m = L.migrate({ v: 1, reqs: rows(), criteria: rows(), nums: rows(), qa: rows(), preCustom: rows() });
  ['reqs', 'criteria', 'nums', 'qa', 'preCustom'].forEach(k => {
    assert.equal(m[k][0].id, 'ab12-x'); assert.equal(m[k][3].id, '7'); assert.notEqual(m[k][2].id, 'undefined');
    m[k].forEach(r => assert.match(r.id, /^[\w-]+$/));
  });
});
test('backupDue only when there is data and it is stale', () => {
  const s = L.defaultState(); assert.equal(L.backupDue(s), false);
  s.reqs.push({}); assert.equal(L.backupDue(s), true);
  s.meta.lastExport = Date.now(); s.meta.updated = Date.now(); assert.equal(L.backupDue(s), false);
  s.meta.lastExport = Date.now() - 5 * 86400000; s.meta.updated = Date.now(); assert.equal(L.backupDue(s), true);
  s.meta.updated = s.meta.lastExport - 1; assert.equal(L.backupDue(s), false);
});
test('compareNum: Thai multipliers are not mixed up', () => {
  assert.equal(L.compareNum('3 แสนล้าน', '3 ล้าน'), 'unit');
  assert.equal(L.compareNum('3 แสน', '3'), 'unit');
  assert.equal(L.compareNum('2 หมื่นล้าน', '20,000 ล้าน'), 'ok');
  assert.equal(L.compareNum('5 แสน', '500,000'), 'ok');
  assert.equal(L.compareNum('1.5bn', '1.5 พันล้านบาท'), 'ok');
  assert.equal(L.compareNum('1 ล้านล้าน', '1 trillion'), 'ok');
  assert.equal(L.compareNum('1 ล้านล้าน', '1 ล้าน'), 'unit');
  assert.equal(L.compareNum('1,200', '1.2K'), 'ok');
  assert.equal(L.compareNum('2.2M', '2.2MM'), 'ok');
  assert.equal(L.compareNum('๒.๒ ล้าน', '2.2 ล้าน'), 'ok');
  assert.equal(L.parseNum('5 ร้อยละ').scale, 1);
});
test('compareNum: signs, bare decimals and percent', () => {
  assert.equal(L.compareNum('-2.2M', '(2.2M)'), 'ok');
  assert.equal(L.compareNum('2.2M', '(2.2M)'), 'bad');
  assert.equal(L.compareNum('2.2', '-฿2.2'), 'bad');
  assert.equal(L.compareNum('-2.2', '-฿2.2'), 'ok');
  assert.equal(L.compareNum('EV (2.2M)', '2.2M'), 'ok');
  assert.equal(L.compareNum('.5M', '5M'), 'bad');
  assert.equal(L.compareNum('0.5M', '.5M'), 'ok');
  assert.equal(L.compareNum('45%', '0.45'), 'unit');
  assert.equal(L.compareNum('45%', '46'), 'bad');
  assert.equal(L.compareNum('0', '0.0'), 'ok');
  assert.equal(L.compareNum('0', '5'), 'bad');
});
test('compareNum uses the unit field without hiding real mismatches', () => {
  assert.equal(L.compareNum('26.4', '26.4 ล้าน', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('26.4', '26,400,000', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('26.4', '26.4', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('11.4', '11.4%', '%'), 'ok');
  assert.equal(L.compareNum('26.4', '26.4 พันล้าน', 'ล้านบาท'), 'unit');
  assert.equal(L.compareNum('26.4', '27 ล้าน', 'ล้านบาท'), 'bad');
  assert.equal(L.compareNum('26.4', '26.4M', 'เท่า'), 'unit');
  assert.equal(L.numSummary([{ value: '26.4', unit: 'ล้านบาท', uses: [{ shown: '26.4 ล้าน' }] }]).warn, 0);
});
test('sumCheck reads thousands commas and multipliers', () => {
  assert.deepEqual(L.sumCheck('1,200, 800', '2,000').values, [1200, 800]);
  assert.equal(L.sumCheck('1,200, 800', '2,000').ok, true);
  assert.equal(L.sumCheck('40 ล้าน, 60 ล้าน', '100 ล้าน').ok, true);
  assert.equal(L.sumCheck('40 ล้าน 60 ล้าน', '100 ล้าน').count, 2);
  assert.deepEqual(L.sumCheck('40,30,30', '').values, [40, 30, 30]);
  assert.deepEqual(L.sumCheck('73.3,100', '').values, [73.3, 100]);
  assert.deepEqual(L.sumCheck('1200,300', '').values, [1200, 300]);
  assert.deepEqual(L.sumCheck('120 (20)', '').values, [120, -20]);
  assert.deepEqual(L.sumCheck('60\n40', '').values, [60, 40]);
});
test('number check: review findings stay fixed', () => {
  assert.equal(L.compareNum('1000', '1K', 'ล้านบาท'), 'bad');
  assert.equal(L.compareNum('1000', '1 พันล้าน', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('1000', '1000', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('45', '45 ล้าน', '%'), 'unit');
  assert.equal(L.compareNum('1 trillion', '1000000000500'), 'round');
  assert.equal(L.compareNum('2.3 ล้าน', '2,300,000'), 'ok');
  assert.equal(L.compareNum('1.1 พันล้าน', '1,100 ล้าน'), 'ok');
  assert.equal(L.sumCheck('60 +40', '100').ok, true);
  assert.equal(L.sumCheck('0.3333334 0.3333334 0.3333332', '1').ok, true);
});
test('sumCheck: written negatives and trillion-scale sums', () => {
  assert.equal(L.sumCheck('120 ( 20 )', '100').ok, true);
  assert.equal(L.sumCheck('120 –20', '100').ok, true);
  assert.equal(L.sumCheck('120 -฿ 20', '100').ok, true);
  assert.equal(L.sumCheck('120฿ 40฿', '160').ok, true);
  assert.equal(L.sumCheck('- 20\n- 80', '').ok, true);
  assert.deepEqual([L.sumCheck('0.17 trillion 0.1 trillion', '0.27 trillion').ok, L.sumCheck('0.17 trillion 0.1 trillion', '0.27 trillion').diff], [true, 0]);
  assert.equal(L.sumCheck('0.17 trillion 0.1 trillion', '270,000,000,001').ok, false);
});
test('sumCheck finds amounts however they are separated', () => {
  const v = t => L.sumCheck(t, '').values;
  assert.deepEqual(v('1,200.50,2,300.50'), [1200.5, 2300.5]);
  assert.deepEqual(v('120 - ฿20'), [120, -20]);
  assert.deepEqual(v('USD40 USD60'), [40, 60]);
  assert.deepEqual(v('10-20'), [10, 20]);
  assert.deepEqual(v('๑,๒๐๐ ๘๐๐'), [1200, 800]);
  assert.deepEqual(v('A 40% / B 60%'), [40, 60]);
  assert.deepEqual(v('A 40% B 60%'), [40, 60]);
  assert.deepEqual(v('A 40 / B 60'), [40, 60]);
  assert.deepEqual(v('A 40 B 60'), [40, 60]);
  assert.deepEqual(v('40 M 60 M'), [40e6, 60e6]);
  assert.deepEqual(v('40 M, 60'), [40e6, 60]);
  assert.deepEqual(v('40M 60M'), [40e6, 60e6]);
  assert.deepEqual(v('40 M 60M'), [40e6, 60e6]);
  assert.deepEqual(v('40 M 60K 5'), [40e6, 60e3, 5]);
  assert.deepEqual(v('A 40 B 50 K 60'), [40, 50, 60]);
  assert.deepEqual(v('A 40 M B 60 M'), [40e6, 60e6]);
  assert.deepEqual(v('A 30 C 30 B 40'), [30, 30, 40]);
  assert.deepEqual(v('A: 40 B: 60'), [40, 60]);
  assert.deepEqual(v('ตลาด: 40 ล้าน คน: 60 ล้าน'), [40e6, 60e6]);
  assert.equal(L.compareNum('2', 'USD 2', 'USD million'), 'unit');
  assert.equal(L.sumCheck('40 60', '100.0000004').ok, false);
  assert.ok(Math.abs(L.sumCheck('40 60', '100.0000004').diff + 4e-7) < 1e-12);
  assert.equal(L.compareNum('2', '฿2', 'ล้านบาท'), 'unit');
  assert.equal(L.compareNum('2', '฿2M', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('2', '2 บาท', 'ล้านบาท'), 'unit');
  assert.equal(L.compareNum('2', '2 ล้านบาท', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('2', '2 บาท', 'บาท'), 'ok');
  assert.deepEqual(v('1M-2M'), [1e6, 2e6]);
  assert.deepEqual(v('120,-20'), [120, -20]);
  assert.deepEqual(v('120 USD-20'), [120, -20]);
  assert.deepEqual(v('USD-20 120'), [-20, 120]);
  assert.deepEqual(v('(1.5M), 2M; .5M'), [-1500000, 2000000, 500000]);
});
test('sumCheck: any list of amounts reads back the same with every separator', () => {
  const lists = [[1200, 800], [40, 30, 30], [1234567, 89, 5.25], [0.5, 1000, 999]];
  for (const l of lists) for (const sep of [' ', ', ', '; ', '\n', ' + ', ' | '])
    for (const w of [x => String(x), x => x.toLocaleString('en-US'), x => '฿' + x.toLocaleString('en-US'), x => x + ' บาท'])
      assert.deepEqual(L.sumCheck(l.map(w).join(sep), '').values, l, JSON.stringify(l.map(w).join(sep)));
});
