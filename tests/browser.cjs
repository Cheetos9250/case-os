/* Playwright smoke test: node tests/browser.cjs [--shots <dir>] — walks every tab, checks no page errors / overflow, data survives reload, backup round-trip. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const shotsIdx = process.argv.indexOf('--shots'), shots = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 820, height: 1180 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('dialog', d => d.accept());
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(base);
  ok(await p.title() === 'case os', 'title is lowercase "case os"');
  ok(/"name": "case os"/.test(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8')), 'manifest name lowercase');

  // requirements: paste -> 3 open, link slides
  await p.goto(base + '#/reqs');
  await p.fill('#reqPaste', '1. ต้องตอบ Synergy\n2. ส่ง Exec Summary 1 หน้า\n- ใช้คำว่า Shareholder Value');
  await p.click('[data-act=reqadd]');
  ok(await p.locator('article.req').count() === 3, '3 requirements added');
  ok(await p.locator('.b.bad').count() === 3, 'all 3 flagged unanswered');
  await p.locator('[data-k=slides]').first().fill('3, 7-9'); await p.locator('[data-k=slides]').first().blur();
  await p.waitForTimeout(100);
  ok(await p.locator('article.req.draft').count() === 1, 'linking slides turns one into draft');
  await p.locator('select[data-k=type]').nth(2).selectOption('concept');

  // numbers
  await p.goto(base + '#/nums');
  await p.fill('#nLabel', 'EV'); await p.fill('#nVal', '2.2'); await p.fill('#nUnit', 'ล้านบาท'); await p.click('[data-act=numadd]');
  await p.click('[data-act=nuadd]');
  await p.locator('[data-nu$="|slide"]').fill('19'); await p.locator('[data-nu$="|shown"]').fill('2.0'); await p.locator('[data-nu$="|shown"]').blur();
  await p.waitForTimeout(100);
  ok(await p.locator('.use.bad').count() === 1, 'mismatch 2.2 vs 2.0 is flagged');
  await p.locator('[data-nu$="|shown"]').fill('2.2'); await p.locator('[data-nu$="|shown"]').blur(); await p.waitForTimeout(100);
  ok(await p.locator('.use.ok').count() === 1, 'fixing it shows ok');
  await p.locator('[data-nu$="|shown"]').fill('2.2 ล้าน'); await p.locator('[data-nu$="|shown"]').blur(); await p.waitForTimeout(100);
  ok(await p.locator('.use.ok').count() === 1, 'the unit field counts: 2.2 [ล้านบาท] = 2.2 ล้าน');
  await p.locator('[data-nu$="|shown"]').fill('2.2 แสนล้าน'); await p.locator('[data-nu$="|shown"]').blur(); await p.waitForTimeout(100);
  ok(await p.locator('.use.unit').count() === 1, '2.2 แสนล้าน is not taken for 2.2 ล้าน');
  await p.click('[data-act=numv][data-v=sum]'); await p.fill('#sumParts', '1,200, 800'); await p.fill('#sumTotal', '2,000'); await p.locator('#sumTotal').blur(); await p.waitForTimeout(200);
  ok(/1,200 \+ 800/.test(await p.locator('main').innerText()) && await p.locator('.okline').count() === 1, 'sum check reads 1,200 as one number and shows what it read');
  await p.fill('#sumParts', '2.0 0.3 0.2 0.3'); await p.fill('#sumTotal', '3.0'); await p.locator('#sumTotal').blur(); await p.waitForTimeout(200);
  ok(/≠ 3/.test(await p.locator('.warnline').first().innerText()), 'sum check flags 2.8 != 3.0');

  // phases
  await p.goto(base + '#/phases');
  await p.fill('[data-date=submit]', '2027-02-05'); await p.locator('[data-date=submit]').blur(); await p.waitForTimeout(100);
  await p.click('[data-act=tog][data-v=p1]');
  await p.locator('[data-gate]').first().check();
  ok(/ม\.ค\./.test(await p.locator('.ph').nth(1).innerText()), 'phase dates computed when submit date set');
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 844 });
    await p.fill('[data-date=submit]', '2027-02-31'); await p.locator('[data-date=submit]').blur();
    await p.waitForSelector('[data-date=submit][aria-invalid="true"]');
    ok(await p.locator('[data-date=submit]').getAttribute('aria-invalid') === 'true' &&
      /วันที่ไม่ถูกต้อง/.test(await p.locator('[role=alert]').innerText()), `impossible date has a plain form message at ${width}px`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `invalid date form fits at ${width}px`);
    await p.fill('[data-date=submit]', '2027-02-05'); await p.locator('[data-date=submit]').blur();
    await p.waitForFunction(() => {
      const input = document.querySelector('[data-date=submit]');
      return input && input.value === '2027-02-05' && !input.hasAttribute('aria-invalid');
    });
  }
  await p.setViewportSize({ width: 820, height: 1180 });

  // QA
  await p.goto(base + '#/qa'); await p.click('[data-act=qaseed]');
  ok(await p.locator('article.qa').count() === 6, 'seed Q&A');
  await p.click('[data-act=drill]'); await p.click('[data-act=drillshow]');
  ok(await p.locator('.drill').count() === 1, 'drill mode');

  // pre-submit + library
  await p.goto(base + '#/pre'); ok(await p.locator('.chk').count() >= 14, 'pre-submit list (incl. concept term)');
  ok(/Shareholder Value/.test(await p.locator('main').innerText()), 'concept requirement appears in pre-submit');
  await p.goto(base + '#/lib'); await p.fill('#libQ', 'synergy'); ok(await p.locator('.lib').count() >= 2, 'library search');
  await p.fill('#libQ', 'zzzz'); ok((await p.textContent('#main')).includes('ไม่พบ'), 'library search with no result says so');

  // reload keeps data
  await p.goto(base + '#/reqs'); await p.reload();
  ok(await p.locator('article.req').count() === 3, 'data survives reload');
  ok(await p.evaluate(() => !!localStorage.getItem('caseos.v1')), 'stored in localStorage');

  // backup round trip
  await p.goto(base + '#/backup');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export]')]);
  const f = path.join(require('os').tmpdir(), 'caseos-test.json'); await dl.saveAs(f);
  const j = JSON.parse(fs.readFileSync(f, 'utf8')); ok(j.app === 'case-os' && j.data.reqs.length === 3, 'export file content');
  await p.click('[data-act=reset]'); await p.goto(base + '#/reqs'); ok(await p.locator('article.req').count() === 0, 'reset clears');
  await p.goto(base + '#/backup'); await p.setInputFiles('#impFile', f); await p.waitForSelector('[data-act=impok]'); await p.click('[data-act=impok]');
  await p.goto(base + '#/reqs'); ok(await p.locator('article.req').count() === 3, 'import restores');
  await p.goto(base + '#/backup'); fs.writeFileSync(f, '{"hello":1}'); await p.setInputFiles('#impFile', f); await p.waitForSelector('.warnline');
  ok(true, 'bad import file rejected with message');
  // crafted backup: markup in every field must stay text, on every page
  const c3 = await b.newContext(), x = await c3.newPage(); x.on('dialog', d => d.accept()); x.on('pageerror', e => errs.push(String(e)));
  const evil = '"><img src=x class=evil onerror="window.pwned=1">', row = { id: evil, text: evil, src: evil, slides: evil, owner: evil, name: evil, weight: evil, pages: evil, label: evil, value: evil, unit: evil, changed: evil, q: evil, a: evil, ev: evil, backup: evil, t: evil };
  const types = ['q', 'concept', 'comp', evil].map((type, i) => ({ ...row, id: evil + i, type, tag: evil, status: evil }));
  fs.writeFileSync(f, JSON.stringify({ app: 'case-os', data: { v: 1, name: evil, modelVersion: evil, dates: { register: evil, release: evil, submit: evil, boot: evil, present: evil, final: evil },
    team: Array(5).fill({ role: evil, name: evil }), meta: { created: evil, updated: evil, lastExport: evil }, gates: { [evil]: evil }, pre: { [evil]: evil },
    reqs: types, criteria: types, qa: types, preCustom: types, nums: [{ ...row, uses: [{ slide: evil, shown: evil, note: evil }] }] } }));
  await x.goto(base + '#/backup'); await x.setInputFiles('#impFile', f); await x.click('[data-act=impok]');
  for (const v of ['home', 'reqs', 'phases', 'nums', 'qa', 'pre', 'lib', 'backup']) {
    await x.goto(base + '#/' + v); if (v === 'backup') await x.reload();
    if (v === 'qa') { await x.click('[data-act=drill]'); await x.click('[data-act=drillshow]'); }
    let n = await x.locator('.evil').count(); if (v === 'nums') { await x.click('[data-act=numv][data-v=slide]'); n += await x.locator('.evil').count(); }
    ok(n === 0 && !(await x.evaluate(() => window.pwned)), 'crafted backup stays plain text: ' + v);
  }
  await c3.close();
  ok(await p.evaluate(() => !!localStorage.getItem('caseos.v1.prev')), 'safety copy kept before replace');

  // corrupt storage is never overwritten silently
  await p.evaluate(() => localStorage.setItem('caseos.v1', '{broken')); await p.goto(base + '#/home'); await p.reload();
  ok(await p.evaluate(() => localStorage.getItem('caseos.v1.corrupt') === '{broken'), 'corrupt data copied aside');
  ok(/อ่านไม่ได้/.test(await p.locator('#banner').innerText()), 'corrupt banner shown');

  // drafts, unsaved typing, focus, clicks right after an edit
  await p.evaluate(() => localStorage.removeItem('caseos.v1')); await p.goto(base + '#/reqs'); await p.reload();
  await p.fill('#reqPaste', 'ร่างที่ยังไม่กดเพิ่ม'); await p.reload();
  ok(await p.inputValue('#reqPaste') === 'ร่างที่ยังไม่กดเพิ่ม', 'typed but not added text survives reload');
  await p.click('[data-act=reqadd]'); ok(await p.inputValue('#reqPaste') === '', 'adding clears the box');
  await p.locator('[data-k=src]').fill('ยังไม่ blur'); await p.reload();
  ok(await p.locator('[data-k=src]').inputValue() === 'ยังไม่ blur', 'field being typed in is saved on reload');
  await p.locator('[data-act=reqf][data-v=open]').focus(); await p.keyboard.press('Enter');
  ok(await p.evaluate(() => document.activeElement.getAttribute('data-v') === 'open'), 'focus stays on the filter chip');
  await p.click('[data-act=reqf][data-v=all]'); await p.locator('[data-k=slides]').fill('4');
  const chip = await p.locator('[data-act=reqf][data-v=done]').boundingBox();
  await p.mouse.move(chip.x + 10, chip.y + 10); await p.mouse.down(); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(150);
  ok(await p.locator('.chip.on[data-v=done]').count() === 1, 'a slow click right after an edit is not lost');
  await p.goto(base + '#/phases'); await p.locator('[data-date=submit]').focus();
  for (const c of '02052027') { await p.keyboard.type(c); await p.waitForTimeout(60); }
  ok(await p.inputValue('[data-date=submit]') === '2027-02-05', 'date typed on the keyboard is not scrambled');
  await p.locator('h1').click(); await p.locator('[data-date=submit]').focus();
  for (const c of '03102027') { await p.keyboard.type(c); await p.waitForTimeout(60); }
  ok(await p.inputValue('[data-date=submit]') === '2027-03-10', 'retyping over an existing date is not scrambled');
  await p.fill('[data-date=submit]', '2027-03-11');
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  ok(JSON.parse(await p.evaluate(() => localStorage.getItem('caseos.v1'))).dates.submit === '2027-03-11',
    'unblurred date edit is saved on pagehide');
  await p.goto(base + '#/qa'); await p.selectOption('#qaF', 'ready'); await p.fill('#qaNew', 'คำถามใหม่'); await p.press('#qaNew', 'Enter');
  ok(await p.locator('article.qa').count() === 1, 'Enter adds a question and the filter does not hide it');
  await p.goto(base + '#/lib'); await p.fill('#libQ', 'synergy'); await p.locator('.lib .ph-h').first().click();
  ok(await p.locator('.lib .ph-h').first().getAttribute('aria-expanded') === 'false', 'a search result can be collapsed');
  const other = await ctx.newPage(); await other.goto(base + '#/reqs'); await other.click('[data-act=critadd]'); await other.close();
  ok(await p.evaluate(() => window.__caseos.state().criteria.length) === 1, 'a save in another tab is picked up');
  await p.goto(base + '#/reqs'); await p.fill('#reqPaste', 'ข้อเดียว'); await p.click('[data-act=reqadd]'); await p.locator('[data-k=src]').last().fill('พิมพ์ค้าง');
  const tab3 = await ctx.newPage(); await tab3.goto(base + '#/reqs'); await tab3.click('[data-act=critadd]'); await tab3.close(); await p.waitForTimeout(100);
  ok(await p.evaluate(() => { const s = window.__caseos.state(); return s.criteria.length === 2 && s.reqs[s.reqs.length - 1].src === 'พิมพ์ค้าง'; }), 'typing here survives a save in another tab');
  await p.evaluate(() => { const P = Storage.prototype, keep = P.setItem; P.setItem = () => { throw new Error('full'); }; document.querySelector('[data-act=critadd]').click(); P.setItem = keep; document.querySelector('[data-act=critadd]').click(); });
  ok(!/บันทึกไม่ได้/.test(await p.textContent('#banner')), 'save error banner goes away once saving works');
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; location.hash = '#/reqs'; }); await p.waitForSelector('#reqPaste');
  await p.fill('#reqPaste', 'xx'); await p.click('[data-act=reqadd]'); await p.waitForTimeout(100);
  ok(/บันทึกไม่ได้/.test(await p.textContent('#toast')), 'failed save says so instead of success');
  await p.reload();
  // long unbroken words and small targets on a phone
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => { const s = window.CaseLogic.defaultState(), w = 'W'.repeat(80);
    s.preCustom = [{ id: 'x', t: w }]; s.nums = [{ id: 'n', label: w, value: '1', unit: '', src: '', uses: [{ slide: w, shown: w, note: '' }] }]; localStorage.setItem('caseos.v1', JSON.stringify(s)); });
  for (const v of ['pre', 'nums']) {
    await p.goto(base + '#/' + v); await p.reload(); if (v === 'nums') await p.click('[data-act=numv][data-v=slide]');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'long word does not scroll sideways: ' + v);
    await p.goto(base + '#/home'); ok(await p.evaluate(() => { const n = document.querySelector('.hero-n'); return n.getBoundingClientRect().height < 80; }), 'countdown number stays on one line'); await p.goto(base + '#/' + v); if (v === 'nums') await p.click('[data-act=numv][data-v=slide]');
    ok(await p.evaluate(() => [...document.querySelectorAll('.tb,.x,.chip')].every(e => e.getBoundingClientRect().height >= 44)), 'buttons at least 44px: ' + v);
  }

  // layouts: no horizontal overflow, per view, 4 viewports x 2 schemes
  await p.evaluate(() => localStorage.removeItem('caseos.v1'));
  for (const [w, h] of [[1440, 900], [1180, 820], [820, 1180], [390, 844]]) for (const cs of ['light', 'dark']) {
    const c2 = await b.newContext({ viewport: { width: w, height: h }, colorScheme: cs }); const q = await c2.newPage();
    q.on('pageerror', e => errs.push(String(e)));
    await q.goto(base);
    await q.evaluate(() => { const L = window.CaseLogic; const s = L.defaultState();
      s.preCustom = [{ id: 'x1', t: 'Sample'.repeat(25) }];
      s.reqs = [{ id: 'a', text: 'ต้องตอบ Key question ข้อ 1 ให้ครบถ้วนและใช้คำของโจทย์ตรงๆ', src: '§1.7', type: 'q', slides: '', owner: '', status: 'draft' }];
      s.nums = [{ id: 'n', label: 'EV', value: '2.2', unit: 'ล้านบาท', src: 'Output!B7', changed: Date.now(), uses: [{ slide: '19', shown: '2.0', note: '' }] }];
      s.qa = [{ id: 'q', q: 'ทำไม premium เท่านี้', a: '', ev: '', backup: '', owner: '', tag: 'deal', status: 'none' }]; localStorage.setItem('caseos.v1', JSON.stringify(s)); });
    for (const v of ['home', 'reqs', 'phases', 'nums', 'qa', 'pre', 'lib', 'backup']) {
      await q.goto(base + '#/' + v); await q.reload();
      if (v === 'phases') await q.click('[data-act=tog][data-v=p2]');
      if (v === 'lib') await q.click('[data-act=tog][data-v=lstress]');
      const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(ov <= 0, `no horizontal overflow ${v} ${w}x${h} ${cs} (${ov})`);
      if (shots && (v === 'home' || v === 'reqs' || v === 'nums' || v === 'phases')) await q.screenshot({ path: path.join(shots, `${v}-${w}-${cs}.png`) });
    }
    if (w >= 900) {
      await q.setViewportSize({ width: w, height: 420 });
      await q.locator('#themeBtn').scrollIntoViewIfNeeded();
      ok(await q.locator('#themeBtn').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'theme reachable on short screens');
    }
    await c2.close();
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
