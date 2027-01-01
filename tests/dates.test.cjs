const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const L = require('../assets/logic.js');

test('parseDate rejects dates that do not exist', () => {
  for (const date of ['2027-02-29', '2027-02-31', '2027-04-31', '2027-13-01', '2027-00-10', '2027-01-00', '2027-1-01', 'not-a-date'])
    assert.equal(L.parseDate(date), null, date);
  assert.equal(L.parseDate('2028-02-29').getDate(), 29);
  assert.equal(L.parseDate('2027-02-28').getDate(), 28);
  assert.equal(L.daysUntil('2027-02-31'), null);
  assert.equal(L.phaseSchedule('2027-02-31', '2027-03-10'), null);
});

test('phaseSchedule compresses short windows without passing the deadline', () => {
  const phases = [1, 2, 3, 5, 6, 7];
  for (const [start, end] of [
    ['2027-01-01', '2027-01-06'],
    ['2027-01-01', '2027-01-07'],
    ['2027-01-01', '2027-01-03'],
    ['2027-01-01', '2027-01-02'],
    ['2027-01-01', '2027-01-01'],
  ]) {
    const schedule = L.phaseSchedule(start, end);
    assert.ok(schedule);
    for (const id of phases) {
      assert.ok(schedule[id].start >= L.parseDate(start), `phase ${id} starts in range`);
      assert.ok(schedule[id].end <= L.parseDate(end), `phase ${id} ends by deadline`);
      assert.ok(schedule[id].start <= schedule[id].end, `phase ${id} has a valid range`);
    }
  }
  assert.equal(L.phaseSchedule('2027-01-02', '2027-01-01'), null);
});

test('phaseSchedule keeps the normal weighted schedule inside the deadline', () => {
  const start = L.parseDate('2027-01-15'), deadline = L.parseDate('2027-02-03');
  const schedule = L.phaseSchedule('2027-01-15', '2027-02-03');
  for (const id of [1, 2, 3, 5, 6, 7]) {
    assert.ok(schedule[id].start >= start);
    assert.ok(schedule[id].end <= deadline);
  }
  assert.equal(+schedule[1].start, +start);
  assert.equal(+schedule[7].end, +deadline);
  assert.ok(schedule[2].start > schedule[1].end);
});

test('service worker precaches every manifest icon', () => {
  const root = path.join(__dirname, '..');
  const icons = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8')).icons;
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const icon of icons) assert.ok(worker.includes("'" + icon.src + "'"), icon.src);
});
