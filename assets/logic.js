/* case os — pure logic (no DOM). Used by the app and by tests/logic.test.cjs */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CaseLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var KEYS = ['reqs', 'criteria', 'gates', 'nums', 'qa', 'pre', 'preCustom', 'team', 'dates', 'meta'];

  function uid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }

  function defaultState() {
    return {
      v: 1,
      name: 'CMCC 2027',
      dates: { register: '2027-01-10', release: '2027-01-15', submit: '', boot: '2027-02-23', present: '2027-03-15', final: '2027-04-02' },
      team: [
        { role: 'Lead / Storyline', name: '' },
        { role: 'Model Owner', name: '' },
        { role: 'Research / Industry', name: '' },
        { role: 'Primary Insight + Ideas', name: '' },
        { role: 'Design + QA + Risk', name: '' }
      ],
      reqs: [], criteria: [], gates: {}, nums: [], qa: [], pre: {}, preCustom: [],
      modelVersion: '',
      meta: { created: Date.now(), updated: 0, lastExport: 0 }
    };
  }

  /* fill missing fields so older / partial data never breaks the app */
  function migrate(o) {
    var d = defaultState();
    if (!o || typeof o !== 'object') return d;
    var s = Object.assign({}, d, o);
    s.dates = Object.assign({}, d.dates, o.dates || {});
    s.meta = Object.assign({}, d.meta, o.meta || {});
    function isObj(x) { return !!x && typeof x === 'object'; }
    /* ids go into HTML attributes and "a|b|c" keys: a crafted backup must not bring in markup */
    function safeId(r) { r.id = /^[\w-]+$/.test(r.id || '') ? String(r.id) : uid(); }
    ['reqs', 'criteria', 'nums', 'qa', 'preCustom'].forEach(function (k) { s[k] = Array.isArray(s[k]) ? s[k].filter(isObj) : []; s[k].forEach(safeId); });
    if (!Array.isArray(s.team) || s.team.length !== 5 || !s.team.every(isObj)) s.team = d.team;
    if (!s.gates || typeof s.gates !== 'object') s.gates = {};
    if (!s.pre || typeof s.pre !== 'object') s.pre = {};
    s.nums.forEach(function (n) { n.uses = Array.isArray(n.uses) ? n.uses.filter(isObj) : []; });
    return s;
  }

  /* strict check for imported files; returns {ok, error, counts} */
  function validateImport(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: 'ไฟล์ไม่ใช่ข้อมูล case os' };
    if (o.app !== 'case-os' || !o.data || typeof o.data !== 'object') return { ok: false, error: 'ไม่พบเครื่องหมาย case os ในไฟล์ (ต้องเป็นไฟล์ที่กด "ดาวน์โหลดสำรอง" จากแอปนี้)' };
    var d = o.data;
    if (d.v !== 1) return { ok: false, error: 'ไฟล์เป็นเวอร์ชันที่แอปนี้ยังไม่รองรับ' };
    var arrays = ['reqs', 'criteria', 'nums', 'qa', 'preCustom'];
    for (var i = 0; i < arrays.length; i++) if (d[arrays[i]] !== undefined && !Array.isArray(d[arrays[i]])) return { ok: false, error: 'ข้อมูล "' + arrays[i] + '" เสียหาย' };
    if (d.dates !== undefined && (typeof d.dates !== 'object' || d.dates === null)) return { ok: false, error: 'ข้อมูลวันที่เสียหาย' };
    var m = migrate(d);
    return { ok: true, state: m, counts: { reqs: m.reqs.length, nums: m.nums.length, qa: m.qa.length, criteria: m.criteria.length } };
  }

  /* "3, 7-9, 12" -> [3,7,8,9,12] ; ignores junk */
  function parseSlides(str) {
    var out = [], seen = {};
    String(str || '').split(/[,\s;、]+/).forEach(function (p) {
      if (!p) return;
      var m = /^(\d{1,3})(?:\s*[-–~]\s*(\d{1,3}))?$/.exec(p);
      if (!m) return;
      var a = +m[1], b = m[2] ? +m[2] : a;
      if (b < a) { var t = a; a = b; b = t; }
      if (b - a > 100) return;
      for (var i = a; i <= b; i++) if (!seen[i]) { seen[i] = 1; out.push(i); }
    });
    return out.sort(function (x, y) { return x - y; });
  }

  /* paste booklet text -> one requirement per non-empty line (strip bullets / numbering) */
  function splitRequirements(text) {
    return String(text || '').split(/\r?\n/).map(function (l) {
      return l.replace(/^\s*(?:[-*•●▪◦]+|\d{1,3}[.)]|\(\d{1,3}\))\s*/, '').trim();
    }).filter(function (l) { return l.length > 1; });
  }

  /* ---- numbers ---- */
  /* multiplier word near the number; longest first, so "แสนล้าน" is never read as "ล้าน" */
  var SCALE_RE = /(ร้อย(?!ละ)|พัน|หมื่น|แสน)?((?:ล้าน)+)|(ร้อย(?!ละ)|พัน|หมื่น|แสน)|(trillion|tn\b)|(billion|bn\b|\bb\b)|(million|mil\b|mn\b|\bmm\b|\bm\b)|(thousand|\bk\b)/i;
  var TH = { 'ร้อย': 1e2, 'พัน': 1e3, 'หมื่น': 1e4, 'แสน': 1e5 };
  function thaiDigits(s) { return String(s).replace(/[๐-๙]/g, function (c) { return c.charCodeAt(0) - 0x0E50; }); }
  function scaleOf(rest) {
    if (/^\s*%/.test(rest)) return 1;                                // "40% B 60%": B is a label, not billion
    var m = SCALE_RE.exec(rest.trim().slice(0, 24).split(/\d/)[0]);   // stop at the next number
    if (!m || m.index >= 10) return 1;
    if (m[2]) return (TH[m[1]] || 1) * Math.pow(1e6, m[2].length / 'ล้าน'.length);
    if (m[3]) return TH[m[3]];
    return m[4] ? 1e12 : m[5] ? 1e9 : m[6] ? 1e6 : 1e3;
  }
  /* parseNum("2.2M") -> {n:2.2, scale:1e6, pct:false} ; null when no number.
     Reads Thai digits, ".5", "-฿2" and accounting negatives: "(2.2M)" = -2.2M */
  function parseNum(str) {
    if (str === null || str === undefined) return null;
    var s = thaiDigits(str).replace(/,/g, '').replace(/[−–]/g, '-').trim();
    var paren = /^\([^()]*\)$/.test(s) && /^\(\s*[฿$€£]?\s*\.?\d/.test(s);
    var m = /(-\s*[฿$€£]\s*|-)?(\d+(?:\.\d+)?|\.\d+)/.exec(s);
    if (!m) return null;
    var rest = s.slice(m.index + m[0].length), n = parseFloat(m[2]);
    return { n: (m[1] || paren) && n ? -n : n, scale: scaleOf(rest), pct: /^\s*(%|เปอร์เซ็นต์)/.test(rest) };
  }
  /* currency stated in a text: THB | USD | EUR | GBP | null. Latin words are read whole ("2MUSD", "USDm"), so "entrepreneur" is not EUR */
  var CUR = { '฿': 'THB', 'บาท': 'THB', thb: 'THB', baht: 'THB', '$': 'USD', 'ดอลลาร์': 'USD', 'เหรียญ': 'USD', usd: 'USD', dollar: 'USD', dollars: 'USD', '€': 'EUR', 'ยูโร': 'EUR', eur: 'EUR', euro: 'EUR', euros: 'EUR', '£': 'GBP', 'ปอนด์': 'GBP', gbp: 'GBP', pound: 'GBP', pounds: 'GBP' };
  var CUR_CODE = /^(?:trillion|tn|billion|bn|b|million|mil|mn|mm|m|thousand|k)?(thb|baht|usd|eur|gbp)(?:trillion|tn|billion|bn|b|million|mil|mn|mm|m|thousand|k)?$/;
  function currencyMarks(s) {
    var re = /บทบาท|ยูโรโซน|[a-z]*\$|[฿€£]|บาท|ดอลลาร์|เหรียญ(?!บาท|ทอง|เงิน)|ยูโร|ปอนด์|[a-z]+/g, out = [], m;
    while ((m = re.exec(s))) {
      var code = CUR_CODE.exec(m[0]), key = code ? code[1] : m[0].slice(-1) === '$' ? '$' : m[0];
      if (Object.prototype.hasOwnProperty.call(CUR, key)) out.push({ cur: CUR[key], at: m.index, end: re.lastIndex });
    }
    return out;
  }
  /* the currency that belongs to the first number (the one parseNum reads): right before it, else after it, else anywhere earlier.
     In "2M ($0.06M)" the $ belongs to the second amount, so the 2M has no stated currency */
  function currencyOf(text) {
    var s = thaiDigits(text || '').toLowerCase().replace(/(\d),(?=\d)/g, '$1'), m = /\d+(?:\.\d+)?|\.\d+/.exec(s);
    if (!m) return (currencyMarks(s)[0] || { cur: null }).cur;
    var head = s.slice(0, m.index), before = currencyMarks(head).pop();
    if (before && /^[\s(:+~≈−–-]*$/.test(head.slice(before.end))) return before.cur;
    var rest = s.slice(m.index + m[0].length), next = rest.search(/\.?\d/);
    if (next >= 0) rest = rest.slice(0, next);
    var after = currencyMarks(rest), last = after[after.length - 1];
    if (next >= 0 && last) {
      var gap = rest.slice(last.end);
      if (gap === '' || (/^\s*[-−–+(]?\s*$/.test(gap) && /[(\[\/=,;|:~≈→]\s*$/.test(rest.slice(0, last.at)))) after.pop();
    }
    return (after[0] || before || { cur: null }).cur;
  }
  var FLOAT = 1e-14;   // only floating-point noise; a real difference of a few baht in a trillion is not "ok"
  function near(x, y, tol) { return Math.abs(x - y) <= Math.abs(x) * tol; }
  /* status of one appearance against the canonical value:
     ok | round (within 0.5%) | unit (same digits, different scale; or same amount, different currency) | bad | empty (cannot read)
     unit (optional) = the model's own unit field: 26.4 + "ล้านบาท" also matches "26.4 ล้าน" and "26,400,000" */
  function compareNum(canon, shown, unit) {
    var st = compareAmount(canon, shown, unit), cur = currencyOf(shown);
    if ((st !== 'ok' && st !== 'round') || !cur) return st;
    return [currencyOf(canon), currencyOf(unit)].some(function (c) { return c && c !== cur; }) ? 'unit' : st;   // 2 ล้านบาท is not 2M USD
  }
  function compareAmount(canon, shown, unit) {
    var a = parseNum(canon), b = parseNum(shown);
    if (!a || !b) return 'empty';
    var u = unit && a.scale === 1 && !a.pct ? parseNum('1 ' + String(unit).replace(/[\d๐-๙]/g, ' ').trim()) : null;
    if (!u || (u.scale === 1 && !u.pct)) return compareParsed(a, b);
    var full = compareParsed({ n: a.n, scale: u.scale, pct: u.pct }, b);
    if (b.scale !== 1 || b.pct || full === 'ok' || /[฿$€£]|บาท|baht|thb|usd|eur|gbp/i.test(thaiDigits(shown))) return full;   // the slide states its own unit ("2 บาท", "฿2"): it must fit the model's
    var bare = compareParsed(a, b);                             // bare digits on the slide: same unit as the model, or written out in full
    return bare === 'bad' ? full : bare;
  }
  function compareParsed(a, b) {
    var av = a.n * a.scale, bv = b.n * b.scale;
    if (a.pct !== b.pct) return a.n === b.n || near(av, bv, 0.005) || near(av, a.pct ? bv * 100 : bv / 100, FLOAT) ? 'unit' : 'bad';
    if (near(av, bv, FLOAT)) return 'ok';
    if (a.n === b.n) return 'unit';
    return near(av, bv, 0.005) ? 'round' : 'bad';
  }
  function numSummary(nums) {
    var bad = 0, warn = 0, unused = 0, uses = 0;
    nums.forEach(function (n) {
      if (!n.uses || !n.uses.length) unused++;
      (n.uses || []).forEach(function (u) {
        uses++;
        var st = compareNum(n.value, u.shown, n.unit);
        if (st === 'bad') bad++; else if (st === 'round' || st === 'unit' || st === 'empty') warn++;
      });
    });
    return { bad: bad, warn: warn, unused: unused, uses: uses, total: nums.length };
  }
  /* find each amount instead of guessing separators: "1,200, 800" -> [1200, 800] ; "40 ล้าน 60 ล้าน" -> two amounts ;
     "USD40 (20) - ฿5" -> [40, -20, -5]. Digits grouped as 1,200 are one number */
  var LONE = /^\s+[kmb]\s*$/i;
  function amounts(text) {
    var s = thaiDigits(text || '').replace(/[−–]/g, '-').replace(/[A-Za-zก-๙]+\s*:/g, ', '), out = [], hits = [], labelled = false, m;
    var re = /(\(\s*[฿$€£]?\s*|-\s*[฿$€£]\s*|-)?(\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/g;
    while ((m = re.exec(s))) hits.push({ at: m.index, end: re.lastIndex, pre: m[1] || '', n: parseFloat(m[2].replace(/,/g, '')) });
    hits.forEach(function (h, i) {
      var last = i === hits.length - 1, raw = s.slice(h.end, last ? s.length : hits[i + 1].at), rest = raw.split(/[,;\n|\/+=]/)[0];
      /* a hyphen glued to the amount before it is a range ("10-20", "1M-2M"), not a minus */
      var range = i > 0 && /^[^\s,;|\/+=]*$/.test(s.slice(hits[i - 1].end, h.at));
      var neg = h.pre.charAt(0) === '(' ? /^[^()]*\)/.test(rest) : h.pre !== '' && !range;
      /* "A 40 B 60": the list opens with a label, so B names the next amount; in "40 B 60 M" B is billion */
      if (!i) labelled = /(^|\s)[A-Za-z]\s+$/.test(s.slice(0, h.at));
      var label = labelled && !last && raw === rest && LONE.test(rest);
      out.push((neg ? -h.n : h.n) * (label ? 1 : scaleOf(rest)));
    });
    return out;
  }
  /* parts must add up to total (default 100) */
  function sumCheck(partsText, totalText) {
    var values = amounts(partsText);
    var t = totalText === '' || totalText === undefined ? { n: 100, scale: 1 } : parseNum(totalText);
    if (!values.length || !t) return null;
    var tidy = function (x, digits) { return +x.toPrecision(digits || 15); };   // drops 0.30000000000000004 but never hides a real difference
    var sum = values.reduce(function (a, v) { return a + v; }, 0), tot = t.n * t.scale;
    var size = values.reduce(function (a, v) { return a + Math.abs(v); }, 0);
    var ok = Math.abs(sum - tot) <= Math.max(1e-9, size * FLOAT);   // big sums carry floating-point noise
    if (ok) sum = tot;
    return { sum: tidy(sum), total: tidy(tot), diff: tidy(tidy(sum) - tidy(tot), 9), ok: ok, count: values.length, values: values.map(function (x) { return tidy(x); }) };
  }

  /* ---- requirements ---- */
  function reqState(r) {
    var slides = parseSlides(r.slides);
    if (!slides.length) return 'open';           // unanswered: no slide linked
    return r.status === 'done' ? 'done' : 'draft';
  }
  function reqSummary(reqs) {
    var o = { total: reqs.length, open: 0, draft: 0, done: 0 };
    reqs.forEach(function (r) { o[reqState(r)]++; });
    return o;
  }
  /* weights add to 100? pages roughly follow weight? */
  function criteriaCheck(rows) {
    var w = 0, p = 0;
    rows.forEach(function (c) { w += +c.weight || 0; p += +c.pages || 0; });
    var flags = rows.map(function (c) {
      var f = [];
      if (!parseSlides(c.slides).length) f.push('no-slides');
      if (p > 0 && w > 0) {
        var share = (+c.pages || 0) / p * 100, wt = (+c.weight || 0) / w * 100;
        if (wt - share >= 10) f.push('few-pages');
      }
      return f;
    });
    return { weight: w, pages: p, flags: flags, weightOk: w === 100 || rows.length === 0 };
  }

  /* ---- dates / phases ---- */
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d) ? null : d;
  }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function daysUntil(dateStr, from) {
    var d = parseDate(dateStr); if (!d) return null;
    return Math.round((d - (from || today())) / DAY);
  }
  function fmtDate(d) {
    var x = typeof d === 'string' ? parseDate(d) : d; if (!x) return '';
    var M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return x.getDate() + ' ' + M[x.getMonth()] + ' ' + x.getFullYear();
  }
  /* weights of the sequential phases 1,2,3,5,6,7 (phase 4 runs in parallel) */
  var SEQ = [[1, 5], [2, 20], [3, 15], [5, 20], [6, 10], [7, 5]];
  /* returns {1:{start,end},...} as Date objects, or null when D0/DS missing or DS <= D0 */
  function phaseSchedule(d0str, dsstr) {
    var d0 = parseDate(d0str), ds = parseDate(dsstr);
    if (!d0 || !ds || ds <= d0) return null;
    var total = Math.round((ds - d0) / DAY) + 1;             // days D0..DS inclusive
    var sum = SEQ.reduce(function (a, x) { return a + x[1]; }, 0);
    var out = {}, acc = 0, cursor = 0;
    SEQ.forEach(function (x, i) {
      acc += x[1];
      var endIdx = i === SEQ.length - 1 ? total : Math.max(cursor + 1, Math.round(acc / sum * total));
      out[x[0]] = { start: new Date(+d0 + cursor * DAY), end: new Date(+d0 + (endIdx - 1) * DAY) };
      cursor = endIdx;
    });
    out[4] = { start: out[3].start, end: out[5].end };      // model: from ideas to end of deck
    return out;
  }
  function currentPhase(sched, now) {
    if (!sched) return null;
    var t = now || today();
    var order = [1, 2, 3, 5, 6, 7];
    for (var i = 0; i < order.length; i++) { var p = sched[order[i]]; if (t >= p.start && t <= p.end) return order[i]; }
    return null;
  }

  /* ---- backup reminder ---- */
  function hasData(s) { return !!(s.reqs.length || s.nums.length || s.qa.length || s.criteria.length || s.preCustom.length || Object.keys(s.gates).length || Object.keys(s.pre).length); }
  function backupDue(s, now) {
    now = now || Date.now();
    if (!hasData(s)) return false;
    var last = s.meta.lastExport || 0;
    if (!last) return true;
    return s.meta.updated > last && now - last > 3 * DAY;
  }

  return {
    uid: uid, defaultState: defaultState, migrate: migrate, validateImport: validateImport, KEYS: KEYS,
    parseSlides: parseSlides, splitRequirements: splitRequirements,
    parseNum: parseNum, compareNum: compareNum, numSummary: numSummary, sumCheck: sumCheck,
    reqState: reqState, reqSummary: reqSummary, criteriaCheck: criteriaCheck,
    parseDate: parseDate, daysUntil: daysUntil, fmtDate: fmtDate, today: today,
    phaseSchedule: phaseSchedule, currentPhase: currentPhase, hasData: hasData, backupDue: backupDue
  };
});
