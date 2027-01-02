const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');

function setup(initial = {}, networkFetch = async () => { throw new Error('offline'); }) {
  const listeners = {}, stores = new Map(), opened = [];
  const cache = {
    async match(request) {
      const key = typeof request === 'string' ? new URL(request, 'https://case.test/').href : request.url;
      const response = stores.get(key) || stores.get(key.split('?')[0]);
      return response && response.clone();
    },
    async put(request, response) { stores.set(typeof request === 'string' ? new URL(request, 'https://case.test/').href : request.url, response.clone()); }
  };
  for (const [path, response] of Object.entries(initial)) stores.set(new URL(path, 'https://case.test/').href, new Response(response));
  const context = {
    URL, Response, fetch: networkFetch, caches: {
      async open(name) { opened.push(name); return cache; },
      async keys() { return []; }
    },
    self: {
      location: { origin: 'https://case.test' },
      addEventListener(type, handler) { listeners[type] = handler; }
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'), 'utf8'), context);
  return {
    opened,
    async handle(path, { mode = 'no-cors', method = 'GET' } = {}) {
      const wait = [];
      let responsePromise;
      listeners.fetch({
        request: { url: new URL(path, 'https://case.test/').href, mode, method },
        respondWith(promise) { responsePromise = promise; },
        waitUntil(promise) { wait.push(promise); }
      });
      return { response: await responsePromise, wait: Promise.all(wait) };
    },
    cache
  };
}

test('cached response returns before the background refresh finishes', async () => {
  let finishFetch;
  const worker = setup({ '/assets/app.js': 'cached version' }, () => new Promise(resolve => { finishFetch = resolve; }));
  const { response, wait } = await worker.handle('/assets/app.js');
  assert.equal(await response.text(), 'cached version');
  assert.equal(worker.opened[0], 'caseos-v3-files');
  finishFetch(new Response('new version'));
  await wait;
  assert.equal(await (await worker.cache.match('https://case.test/assets/app.js')).text(), 'new version');
});

test('offline navigation falls back to the cached app shell', async () => {
  const worker = setup({ '/index.html': 'offline shell' });
  const { response } = await worker.handle('/', { mode: 'navigate' });
  assert.equal(await response.text(), 'offline shell');
});

test('a failed cache write still returns the network response', async () => {
  const worker = setup({}, async () => new Response('fresh from network'));
  worker.cache.put = async () => { throw new Error('QuotaExceededError'); };
  const { response, wait } = await worker.handle('/assets/app.js');
  assert.equal(await response.text(), 'fresh from network');
  await wait;
});
