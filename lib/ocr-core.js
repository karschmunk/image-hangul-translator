(() => {
  const HANGUL = /[\uAC00-\uD7A3]/g;
  const TILE_H = 2400;
  const OVERLAP = 240;
  const MIN_WORD_CONF = 50;
  const SHORT_WORD_CONF = 80;
  const GAP = 1.5;
  const BIG_LINE = 45;
  const BIG_TARGET = 40;

  const ocrScale = w => (w < 700 ? Math.min(2, 1400 / w) : w > 2000 ? 1600 / w : 1);

  const planTiles = h => {
    if (h <= TILE_H) return [{ y: 0, h, own0: 0, own1: h }];
    const tiles = [];
    for (let y = 0; y < h; y += TILE_H - OVERLAP) {
      const th = Math.min(TILE_H, h - y);
      const last = y + th >= h;
      tiles.push({ y, h: th, own0: y === 0 ? 0 : y + OVERLAP / 2, own1: last ? h : y + th - OVERLAP / 2 });
      if (last) break;
    }
    return tiles;
  };

  const meanConf = words => words.reduce((s, w) => s + w.confidence, 0) / words.length;

  const isKorean = ({ text, words }) => {
    const chars = text.replace(/\s/g, '');
    const n = (chars.match(HANGUL) || []).length;
    const ratio = n / chars.length;
    const wordConf = meanConf(words.filter(w => w.text.match(HANGUL)));
    return n >= 2 && wordConf >= (n < 4 ? SHORT_WORD_CONF : MIN_WORD_CONF)
      && (ratio >= 0.6 || (ratio >= 0.3 && meanConf(words) >= 50));
  };

  const segments = line => {
    const { y0, y1 } = line.bbox;
    const segs = [];
    let at = 0;
    for (const w of line.words) {
      const start = line.text.indexOf(w.text, at);
      at = start + w.text.length;
      const s = segs.at(-1);
      if (s && w.bbox.x0 - s.x1 < GAP * (y1 - y0)) Object.assign(s, { x1: w.bbox.x1, end: at }).words.push(w);
      else segs.push({ words: [w], x0: w.bbox.x0, x1: w.bbox.x1, y0, y1, start, end: at });
    }
    return segs.map(s => ({ ...s, text: line.text.slice(s.start, s.end).replace(/\s+/g, ' ').trim() }));
  };

  const rawLines = blocks => (blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));

  const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1
    && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.3 * Math.min(a.y1 - a.y0, b.y1 - b.y0);
  const union = (a, b) => !a ? b : ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

  const hangulBox = l => l.words.filter(w => w.text.match(HANGUL)).map(w => w.bbox).reduce(union, undefined);

  const bigCrops = (lines, w, h) => {
    const boxes = lines.map(hangulBox).filter(Boolean);
    let regions = [];
    for (const box of boxes) {
      if (box.y1 - box.y0 <= BIG_LINE) continue;
      let r = box;
      for (const o of [...regions, ...boxes]) if (overlaps(r, o)) r = union(r, o);
      regions = regions.filter(o => !overlaps(r, o)).concat(r);
    }
    return regions.map(r => {
      const pad = (r.y1 - r.y0) * 0.15;
      return { x0: Math.max(0, r.x0 - pad), y0: Math.max(0, r.y0 - pad), x1: Math.min(w, r.x1 + pad), y1: Math.min(h, r.y1 + pad), k: Math.min(1, BIG_TARGET / (r.y1 - r.y0)) };
    });
  };

  const replaceCrop = (lines, c, redone) => {
    const inside = ({ bbox: b }) => (b.x0 + b.x1) / 2 > c.x0 && (b.x0 + b.x1) / 2 < c.x1 && (b.y0 + b.y1) / 2 > c.y0 && (b.y0 + b.y1) / 2 < c.y1;
    const move = b => ({ x0: c.x0 + b.x0 / c.k, x1: c.x0 + b.x1 / c.k, y0: c.y0 + b.y0 / c.k, y1: c.y0 + b.y1 / c.k });
    return lines.filter(l => !inside(l)).concat(redone.map(l => ({ ...l, bbox: move(l.bbox), words: l.words.map(w => ({ ...w, bbox: move(w.bbox) })) })));
  };

  const tileLines = (lines, tile, scale) => {
    const out = [];
    for (const l of lines)
      for (const { text, words, x0, x1, y0, y1 } of segments(l)) {
        const cy = tile.y + (y0 + y1) / 2;
        if (cy < tile.own0 || cy >= tile.own1 || !isKorean({ text, words })) continue;
        out.push({ text, x0: x0 / scale, x1: x1 / scale, y0: (tile.y + y0) / scale, y1: (tile.y + y1) / scale });
      }
    return out;
  };

  const addMissing = (lines, extra) => lines.concat(extra.filter(e => !lines.some(l => overlaps(l, e))));

  const groupLines = lines => {
    const groups = [];
    for (const l of [...lines].sort((a, b) => a.y0 - b.y0)) {
      const h = l.y1 - l.y0;
      const g = groups.find(g => l.y0 - g.y1 < 0.9 * Math.max(h, g.lh) && l.y0 >= g.y0 && l.x0 < g.x1 && l.x1 > g.x0);
      if (g) {
        const sep = Math.abs(h - g.lh) > 0.25 * g.lh || /[.!?。다요]$/.test(g.lines.at(-1)) ? '\n' : ' ';
        g.lines.push(sep, l.text);
        Object.assign(g, { x0: Math.min(g.x0, l.x0), x1: Math.max(g.x1, l.x1), y1: Math.max(g.y1, l.y1), lh: h });
      } else groups.push({ ...l, lines: [l.text], lh: h });
    }
    return groups;
  };

  const toBlocks = (groups, w, h) => groups.map(g => ({
    ko: g.lines.join(''),
    box: [g.x0 / w, g.y0 / h, g.x1 / w, g.y1 / h].map(v => Math.round(v * 1e4) / 1e4)
  }));

  const api = { ocrScale, planTiles, rawLines, bigCrops, replaceCrop, tileLines, groupLines, toBlocks, isKorean, segments, addMissing };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.OcrCore = api;
})();
