const Ocr = (() => {
  const base = browser.runtime.getURL('vendor/');
  const OTSU = '0', SAUVOLA = '2';
  let worker;

  const getWorker = () => worker ??= Tesseract.createWorker('kor', Tesseract.OEM.LSTM_ONLY, {
    workerPath: base + 'tesseract/worker.min.js',
    corePath: base + 'core/',
    langPath: base + 'lang',
    workerBlobURL: false,
    cacheMethod: 'none'
  }).catch(e => { worker = undefined; throw e; });

  async function rereadBig(ocr, canvas, lines) {
    const crops = OcrCore.bigCrops(lines, canvas.width, canvas.height);
    if (!crops.length) return lines;
    await ocr.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE });
    try {
      for (const c of crops) {
        const crop = new OffscreenCanvas(Math.round((c.x1 - c.x0) * c.k), Math.round((c.y1 - c.y0) * c.k));
        crop.getContext('2d').drawImage(canvas, c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0, 0, 0, crop.width, crop.height);
        const { data } = await ocr.recognize(crop, {}, { text: false, blocks: true });
        lines = OcrCore.replaceCrop(lines, c, OcrCore.rawLines(data.blocks));
      }
    } finally {
      await ocr.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK });
    }
    return lines;
  }

  async function readTile(ocr, canvas, thresholding_method) {
    await ocr.setParameters({ thresholding_method });
    const { data } = await ocr.recognize(canvas, {}, { text: false, blocks: true });
    return rereadBig(ocr, canvas, OcrCore.rawLines(data.blocks));
  }

  async function recognize(blob, onProgress) {
    const bmp = await createImageBitmap(blob);
    const { width: w, height: h } = bmp;
    const s = OcrCore.ocrScale(w);
    const W = Math.round(w * s), H = Math.round(h * s);
    const tiles = OcrCore.planTiles(H);
    const ocr = await getWorker();
    const lines = [];
    let blocks = [];
    try {
      for (const [i, t] of tiles.entries()) {
        const canvas = new OffscreenCanvas(W, t.h);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, W, t.h);
        ctx.drawImage(bmp, 0, t.y / s, w, t.h / s, 0, 0, W, t.h);
        const otsu = OcrCore.tileLines(await readTile(ocr, canvas, OTSU), t, s);
        lines.push(...OcrCore.addMissing(otsu, OcrCore.tileLines(await readTile(ocr, canvas, SAUVOLA), t, s)));
        blocks = OcrCore.toBlocks(OcrCore.groupLines(lines), w, h);
        if (i < tiles.length - 1) await onProgress?.(blocks);
      }
    } finally {
      bmp.close();
    }
    return blocks;
  }

  return { recognize };
})();
