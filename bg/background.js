const MAX_CACHE = 400;
const CACHE_VERSION = 5;
const cache = new Map();
const queue = [];
let busy = false;
let lastError = '';

browser.storage.local.get('cache').then(({ cache: saved }) => {
  if (saved?.v === CACHE_VERSION) for (const [url, entry] of Object.entries(saved.entries)) cache.set(url, entry);
});

let saveTimer;
function remember(url, blocks) {
  cache.delete(url);
  cache.set(url, { blocks, t: Date.now() });
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => browser.storage.local.set({ cache: { v: CACHE_VERSION, entries: Object.fromEntries(cache) } }), 2000);
}

async function translated(blocks) {
  const res = await Translate.blocks(blocks, await Settings.get());
  if (res.error) lastError = res.error;
  return res;
}

const badge = () => browser.browserAction.setBadgeText({ text: queue.length + busy ? String(queue.length + busy) : '' });
browser.browserAction.setBadgeBackgroundColor({ color: '#ff5c8a' });

function send(job, msg) {
  for (const { tabId, frameId } of job.targets)
    browser.tabs.sendMessage(tabId, { type: 'blocks', url: job.url, ...msg }, { frameId }).catch(() => {});
}

async function pump() {
  if (busy || !queue.length) return badge();
  busy = true;
  const job = queue.shift();
  badge();
  try {
    const blocks = await Ocr.recognize(new Blob([job.buf]), async partial => send(job, { ...(await translated(partial)), done: false }));
    const res = await translated(blocks);
    remember(job.url, res.blocks);
    send(job, { ...res, done: true });
  } catch (e) {
    lastError = `OCR failed: ${e.message || e}`;
    console.error(lastError, job.url);
    send(job, { blocks: [], done: true, error: lastError });
  }
  busy = false;
  pump();
}

const handlers = {
  settings: () => Settings.get(),
  async lookup({ url }) {
    const hit = cache.get(url);
    return hit ? (await translated(hit.blocks)).blocks : null;
  },
  ocr({ url, buf }, sender) {
    const target = { tabId: sender.tab.id, frameId: sender.frameId };
    const job = queue.find(j => j.url === url);
    if (job) job.targets.push(target);
    else queue.push({ url, buf, targets: [target] });
    pump();
  },
  cancel({ url }, sender) {
    const i = queue.findIndex(j => j.url === url);
    if (i < 0) return;
    queue[i].targets = queue[i].targets.filter(t => t.tabId !== sender.tab.id);
    if (!queue[i].targets.length) queue.splice(i, 1);
    badge();
  },
  status: () => ({ pending: queue.length + busy, lastError, cached: cache.size }),
  clearCache() {
    cache.clear();
    lastError = '';
    return browser.storage.local.remove('cache');
  }
};

browser.runtime.onMessage.addListener((msg, sender) => handlers[msg.type]?.(msg, sender));
