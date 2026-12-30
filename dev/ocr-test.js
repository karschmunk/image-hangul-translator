const fs = require('fs');
const sharp = require('sharp');
const Tesseract = require('tesseract.js');
const C = require('../lib/ocr-core.js');

(async () => {
  const worker = await Tesseract.createWorker('kor', 1, {
    langPath: require.resolve('@tesseract.js-data/kor/package.json').replace('package.json', '4.0.0_best_int'),
    cachePath: '.tess-cache'
  });
  const out = {};
  for (const f of process.argv.slice(2)) {
    const m = await sharp(f).metadata(), s = C.ocrScale(m.width);
    const W = Math.round(m.width * s), H = Math.round(m.height * s);
    const buf = await sharp(f).flatten({ background: '#fff' }).resize(W, H).png().toBuffer();
    const lines = [], t0 = Date.now();
    for (const t of C.planTiles(H)) {
      const tile = await sharp(buf).extract({ left: 0, top: t.y, width: W, height: t.h }).png().toBuffer();
      const { data } = await worker.recognize(tile, {}, { blocks: true });
      lines.push(...C.tileLines(C.rawLines(data.blocks), t, s));
    }
    out[f] = C.toBlocks(C.groupLines(lines), m.width, m.height).map(b => ({ ...b, en: 'EN: ' + b.ko }));
    console.log(f, `${Date.now() - t0}ms`, out[f].map(b => b.ko));
  }
  fs.writeFileSync('blocks.json', JSON.stringify(out));
  await worker.terminate();
})();
