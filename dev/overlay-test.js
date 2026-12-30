const fs = require('fs');
const http = require('http');
const path = require('path');
const P = require('puppeteer-core');

const blocks = JSON.parse(fs.readFileSync('blocks.json'));
const tag = process.argv[2] || 'anchor';
const server = http.createServer((q, r) => fs.createReadStream(path.join(__dirname, q.url.split('?')[0])).on('error', () => r.writeHead(404).end()).pipe(r)).listen(8765);

(async () => {
  const b = await P.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage();
  await pg.setViewport({ width: 1100, height: 800 });
  pg.on('pageerror', e => console.log('ERR', e.message));
  await pg.evaluateOnNewDocument((blocks, noAnchor) => {
    if (noAnchor) { const o = CSS.supports.bind(CSS); CSS.supports = (a, b) => /anchor/.test(a + b) ? false : o(a, b); }
    const L = [];
    globalThis.browser = {
      runtime: {
        sendMessage: async m => {
          if (m.type === 'settings') return { enabled: true, disabledSites: [], minW: 120, minH: 60 };
          if (m.type === 'ocr') setTimeout(() => L.forEach(f => f({ type: 'blocks', url: m.url, blocks: blocks[m.url.split('/').pop()] || [], done: true })), 300);
          return null;
        },
        onMessage: { addListener: f => L.push(f) }
      },
      storage: { onChanged: { addListener() {} } }
    };
  }, blocks, tag === 'noanchor');
  await pg.goto('http://localhost:8765/page.html');
  await pg.addScriptTag({ path: path.join(__dirname, '../content/content.js') });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const [i, y] of [0, 700, 1500].entries()) {
    await pg.evaluate(y => scrollTo(0, y), y);
    await wait(1200);
    await pg.screenshot({ path: `shot-${tag}-${i + 1}.png` });
  }
  await b.close();
  server.close();
})();
