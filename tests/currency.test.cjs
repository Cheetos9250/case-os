const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../assets/logic.js');

const NAMES = {
  THB: ['บาท', '฿', 'THB', 'baht', 'thb', 'Baht'],
  USD: ['ดอลลาร์', '$', 'US$', 'USD', 'usd', 'us$', 'เหรียญ', 'dollar', 'US dollars'],
  EUR: ['ยูโร', '€', 'EUR', 'eur', 'euro', 'Euros'],
  GBP: ['ปอนด์', '£', 'GBP', 'gbp', 'pound', 'pounds']
};
test('every currency name: same currency is ok, another is flagged, in the value, the unit and on the slide', () => {
  for (const a in NAMES) for (const b in NAMES) for (const x of NAMES[a]) for (const y of NAMES[b]) {
    const want = a === b ? 'ok' : 'unit';
    for (const shown of [`2M ${y}`, `${y}2M`, `${y} 2M`, `2 ล้าน${y}`]) {
      const msg = `${x} vs ${shown}`;
      assert.equal(L.compareNum('2', shown, 'ล้าน' + x), want, 'unit ' + msg);
      assert.equal(L.compareNum(`2M ${x}`, shown, ''), want, 'value ' + msg);
      assert.equal(L.compareNum(`${x}2M`, shown), want, 'value before ' + msg);
    }
  }
});
test('a currency mismatch counts as a point to check', () => {
  const s = L.numSummary([{ value: '2', unit: 'ล้านบาท', uses: [{ shown: '2M USD' }, { shown: '฿2M' }] }]);
  assert.equal(s.warn, 1); assert.equal(s.bad, 0);
});
test('rounding does not hide a currency mismatch; different amounts stay bad', () => {
  assert.equal(L.compareNum('100', '100.4M USD', 'ล้านบาท'), 'unit');
  assert.equal(L.compareNum('100', '100.4M THB', 'ล้านบาท'), 'round');
  assert.equal(L.compareNum('2', '3M USD', 'ล้านบาท'), 'bad');
  assert.equal(L.compareNum('2M USD', '2M USD', 'ล้านบาท'), 'unit');   // the model contradicts itself
});
test('no currency on one side: unchanged', () => {
  assert.equal(L.compareNum('2', '2M', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('2', '2', 'ล้านบาท'), 'ok');
  assert.equal(L.compareNum('2', '2M USD', 'ล้าน'), 'ok');
  assert.equal(L.compareNum('2M', '2M USD'), 'ok');
  assert.equal(L.compareNum('abc', 'USD', 'บาท'), 'empty');
});
test('words that only contain a currency name do not state one', () => {
  for (const w of ['entrepreneur', 'Europe', 'eurozone', 'constructor']) assert.equal(L.compareNum('2 บาท', '2 ' + w), 'ok', w);
  assert.equal(L.compareNum('2 USD', '2 บทบาท'), 'ok');
  assert.equal(L.compareNum('2 USD', '2 ยูโรโซน'), 'ok');
  assert.equal(L.compareNum('2 บาท', '2 เหรียญบาท'), 'ok');
  assert.equal(L.compareNum('2 บาท', '2 เหรียญทอง'), 'ok');
});
test('the currency is the one that belongs to the compared number', () => {
  const c = s => L.compareNum('2', s, 'ล้านบาท');
  for (const s of ['2M ($0.06M)', '2M (US$ 0.06M)', '2M, USD 60K', '฿2M / $60,000', '2M THB (2M USD)']) assert.equal(c(s), 'ok', s);
  for (const s of ['2M USD (฿70M)', 'USD 2M (THB 70M)', '2M USD ปี 2027', '2M USD 2027', '2M USD-3M USD', '2M (USD)', 'Revenue (USD m) 2M',
    '2,000,000 usd', '๒ ล้านดอลลาร์', '2,000,000USD', 'USDm 2M']) assert.equal(c(s), 'unit', s);
});
