/* "ซ้อมกับ AI" on a Q&A card: harder follow-up questions and one tip. Sends only that card's question, answer and evidence, and only
   when tapped. Uses the Study OS sign-in of this browser (same site); the OpenRouter key is in the Worker (study-os workers/os-ai). */
(function () {
  'use strict';
  var API = 'https://study-os-ai.kasidit09022550.workers.dev/ai', SYNC = 'https://vocabloom-progress-cas-prod.kasidit09022550.workers.dev';
  function key() {
    try {
      var e = JSON.parse(localStorage.getItem('study-sync-progress-key-v1') || 'null');
      return e && (e.endpoint === SYNC || e.endpoint === location.origin + '/sync') && typeof e.key === 'string' && !(e.exp && e.exp < Date.now()) ? e.key.trim() : '';
    } catch (e) { return ''; }
  }
  window.CaseAI = {
    ready: function () { return !!key(); },
    judge: function (q) {
      return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sync-Key': key() }, signal: AbortSignal.timeout(100000),
        body: JSON.stringify({ task: 'judge', question: q.q, answer: q.a, evidence: q.ev }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(r.status === 429 ? 'โควตา AI หมดชั่วคราว ลองใหม่ภายหลัง' : r.status === 401 ? 'เข้าสู่ระบบใน Study OS ใหม่ก่อน' : 'AI ยังใช้ไม่ได้ตอนนี้'); return j; }); });
    }
  };
})();
