(() => {
  if (globalThis.__hangulSubs) return;
  globalThis.__hangulSubs = true;

  const ANCHOR = CSS.supports('top', 'anchor(--a top)');
  const POPOVER = 'showPopover' in HTMLElement.prototype;
  const items = new Map();
  const results = new Map();
  const inflight = new Set();
  let settings, active = false, seq = 0, manual = !ANCHOR;

  const STYLE = `
    .box{position:relative;width:100%;height:100%;container-type:size;font:14px/1.3 system-ui,sans-serif;color:#fff;pointer-events:none}
    .bar,.list,.chip,.tip{pointer-events:auto;background:rgba(0,0,0,.84);color:#fff;transition:opacity .15s}
    .bar:hover,.list:hover{opacity:.12}
    .list{position:absolute;left:0;right:0;bottom:0;max-height:45%;overflow:auto;padding:.45em .7em;text-align:center;font-size:clamp(10px,min(4.4cqi,6cqh),18px)}
    .list p{margin:0}
    .n{color:#ff5c8a;font-weight:700;margin-right:.35em}
    .bar{position:absolute;left:0;right:0;display:flex;gap:1em;padding:.35em .7em;text-align:center;font-size:clamp(10px,min(3.6cqi,6cqh),18px);white-space:pre-line}
    .bar>span{flex:1}
    .dot{position:absolute;width:1.6em;height:1.6em;border-radius:50%;background:#ff5c8a;color:#fff;font:700 clamp(10px,3.4cqi,14px)/1.6em system-ui,sans-serif;text-align:center;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff}
    .chip{position:absolute;right:4px;bottom:4px;border:0;border-radius:11px;font:700 11px/1 system-ui,sans-serif;padding:6px 7px;cursor:pointer}
    .tip{position:absolute;top:calc(100% + 4px);right:0;width:240px;padding:8px 10px;border-radius:4px;white-space:pre-line}
    .ko{opacity:.75;font-size:.85em}
    @media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

  const msg = m => browser.runtime.sendMessage(m);

  const el = (tag, cls, text, style) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (style) Object.assign(e.style, style);
    return e;
  };

  const label = b => b.en || b.ko;
  const urlOf = img => img.currentSrc || img.src;
  const skipUrl = url => !url || /^data:image\/svg|\.svg(\?|#|$)/i.test(url);

  async function fetchBytes(url) {
    for (const f of [fetch, globalThis.content?.fetch]) {
      if (!f) continue;
      try {
        const r = await f(url, { cache: 'force-cache', credentials: 'include' });
        if (r.ok) return await r.arrayBuffer();
      } catch {}
    }
    return null;
  }

  async function request(url) {
    if (results.get(url)?.done || inflight.has(url)) return;
    inflight.add(url);
    const hit = await msg({ type: 'lookup', url });
    if (hit) return update({ url, blocks: hit, done: true });
    const buf = await fetchBytes(url);
    if (!inflight.has(url)) return;
    if (!buf) return update({ url, blocks: [], done: true, error: 'fetch failed' });
    msg({ type: 'ocr', url, buf });
  }

  function update({ url, blocks, done, error }) {
    results.set(url, { blocks, done, error });
    if (done) inflight.delete(url);
    for (const [img, it] of items) if (it.url === url) render(img);
  }

  function consider(img) {
    const it = items.get(img);
    if (!it?.near || !active) return;
    if (!img.complete || !img.naturalWidth) {
      if (!it.waiting) img.addEventListener('load', () => { it.waiting = false; consider(img); }, { once: true });
      it.waiting = true;
      return;
    }
    const url = urlOf(img);
    const r = img.getBoundingClientRect();
    if (skipUrl(url) || r.width < settings.minW || r.height < settings.minH
      || img.naturalWidth < settings.minW || img.naturalHeight < settings.minH) return;
    it.url = url;
    render(img);
    request(url);
  }

  function leave(img) {
    const it = items.get(img);
    hide(it);
    const url = it.url;
    if (!url || !inflight.has(url) || results.get(url)?.done) return;
    for (const [, o] of items) if (o.url === url && o.near) return;
    inflight.delete(url);
    msg({ type: 'cancel', url });
  }

  const near = new IntersectionObserver(entries => {
    for (const e of entries) {
      const it = items.get(e.target);
      if (!it) continue;
      if (e.isIntersecting) {
        const { boundingClientRect: b, intersectionRect: i } = e;
        it.vis = [i.top - b.top, b.right - i.right, b.bottom - i.bottom, i.left - b.left];
        if (it.shown) clip(e.target, it);
      }
      if (it.near === e.isIntersecting) continue;
      it.near = e.isIntersecting;
      it.near ? consider(e.target) : leave(e.target);
    }
  }, { rootMargin: '100% 0px', threshold: Array.from({ length: 101 }, (_, i) => i / 100) });

  const resized = new ResizeObserver(entries => entries.forEach(e => render(e.target)));

  function track(img) {
    if (items.has(img)) return;
    items.set(img, { near: false });
    near.observe(img);
  }

  function untrack(img) {
    const it = items.get(img);
    if (!it) return;
    leave(img);
    it.host?.remove();
    near.unobserve(img);
    resized.unobserve(img);
    items.delete(img);
  }

  function makeHost(img, it) {
    const host = el('hangul-subs');
    const root = host.attachShadow({ mode: 'closed' });
    root.append(el('style', null, STYLE), (it.box = el('div', 'box')));
    const css = ['position:fixed', 'margin:0', 'padding:0', 'border:0', 'background:none', 'overflow:visible',
      'pointer-events:none', 'z-index:2147483647', 'color-scheme:normal', 'inset:auto'];
    if (!manual) {
      const name = it.anchor = `--hangul-subs-${++seq}`;
      css.push(`position-anchor:${name}`, 'top:anchor(top)', 'left:anchor(left)', 'width:anchor-size(width)', 'height:anchor-size(height)', 'position-visibility:anchors-visible', 'position-visibility:anchor-visible');
    }
    host.style.cssText = css.map(c => c + '!important').join(';');
    if (POPOVER) host.popover = 'manual';
    document.documentElement.append(host);
    resized.observe(img);
    return host;
  }

  function place(img, it) {
    if (!manual) return img.style.setProperty('anchor-name', it.anchor);
    const r = img.getBoundingClientRect();
    for (const [k, v] of Object.entries({ top: r.top, left: r.left, width: r.width, height: r.height }))
      it.host.style.setProperty(k, v + 'px', 'important');
  }

  function show(it) {
    it.shown = true;
    if (POPOVER && !it.host.matches(':popover-open')) it.host.showPopover();
    else if (!POPOVER) it.host.style.removeProperty('display');
  }

  function hide(it) {
    if (!it?.host) return;
    it.shown = false;
    if (POPOVER) it.host.matches(':popover-open') && it.host.hidePopover();
    else it.host.style.setProperty('display', 'none', 'important');
  }

  function render(img) {
    const it = items.get(img);
    const blocks = results.get(it?.url)?.blocks;
    if (!active || !it?.near || !blocks?.length) return hide(it);
    it.host ??= makeHost(img, it);
    place(img, it);
    const r = img.getBoundingClientRect();
    if (!r.width) return hide(it);
    it.box.replaceChildren(...build(blocks, r.width, r.height));
    show(it);
    for (const bar of it.box.querySelectorAll('.bar'))
      if (bar.offsetTop + bar.offsetHeight > r.height) Object.assign(bar.style, { top: 'auto', bottom: '0' });
    clip(img, it);
  }

  const covers = e => e.tagName !== 'HANGUL-SUBS' && (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(e.tagName)
    || (getComputedStyle(e).backgroundColor.match(/[\d.]+/g)?.[3] ?? 1) > 0.5);

  const shows = (img, x, y) => {
    for (const e of document.elementsFromPoint(x, y)) {
      if (e === img) return true;
      if (covers(e)) return false;
    }
    return false;
  };

  function visibleTop(img, r, [t, rt, bt, l]) {
    const x = r.left + (l + r.width - rt) / 2;
    const y0 = Math.max(r.top + t, 0), y1 = Math.min(r.bottom - bt, innerHeight) - 1;
    if (x < 0 || x >= innerWidth || y1 - y0 < 4 || getComputedStyle(img).pointerEvents === 'none') return t;
    let lo, hi;
    for (let k = 0; k <= 8 && hi === undefined; k++) {
      const y = y0 + (y1 - y0) * k / 8;
      shows(img, x, y) ? (hi = y) : (lo = y);
    }
    if (hi === undefined) return r.height;
    if (lo === undefined) return t;
    while (hi - lo > 2) {
      const m = (lo + hi) / 2;
      shows(img, x, m) ? (hi = m) : (lo = m);
    }
    return hi - r.top;
  }

  function clip(img, it) {
    const r = img.getBoundingClientRect();
    const [, rt, bt, l] = it.vis;
    const top = img.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? visibleTop(img, r, it.vis) : r.height;
    const side = d => d > 0.5 ? d + 'px' : '-100vmax';
    it.host.style.setProperty('clip-path', top >= r.height ? 'inset(50%)' : `inset(${side(top)} ${side(rt)} ${side(bt)} ${side(l)})`, 'important');
  }

  const rows = blocks => {
    const out = [];
    for (const b of [...blocks].sort((a, c) => a.box[1] - c.box[1])) {
      const row = out.find(r => r.some(o => b.box[1] < o.box[3] && b.box[3] > o.box[1]));
      row ? row.push(b) : out.push([b]);
    }
    return out.map(r => r.sort((a, c) => a.box[0] - c.box[0]));
  };

  function build(blocks, w, h) {
    if (w < 170) {
      const tip = el('div', 'tip', blocks.map(label).join('\n'));
      tip.hidden = true;
      const chip = el('button', 'chip', 'EN');
      chip.onclick = e => { e.preventDefault(); e.stopPropagation(); tip.hidden = !tip.hidden; };
      return [chip, tip];
    }
    if (h > innerHeight * 1.2)
      return rows(blocks).map(row => {
        const bar = el('div', 'bar', null, { top: Math.max(...row.map(b => b.box[3])) * 100 + '%' });
        bar.append(...row.map(b => el('span', null, label(b))));
        return bar;
      });
    const list = el('div', 'list');
    const numbered = blocks.length > 2;
    blocks.forEach((b, i) => {
      const p = el('p', null, numbered ? null : label(b));
      if (numbered) p.append(el('span', 'n', String(i + 1)), label(b));
      list.append(p);
    });
    const dots = numbered
      ? blocks.map((b, i) => el('div', 'dot', String(i + 1), { left: Math.max(b.box[0] * 100, 3) + '%', top: Math.max(b.box[1] * 100, 3) + '%' }))
      : [];
    return [...dots, list];
  }

  const drifted = (img, it) => {
    const a = img.getBoundingClientRect(), b = it.host.getBoundingClientRect();
    return b.width && Math.abs(a.top - b.top) + Math.abs(a.left - b.left) > 2;
  };

  let frame = 0;
  const reposition = () => frame ||= requestAnimationFrame(() => {
    frame = 0;
    for (const [img, it] of items) {
      if (!it.shown) continue;
      if (!manual && drifted(img, it)) manual = true;
      if (manual) place(img, it);
      clip(img, it);
    }
  });
  addEventListener('scroll', reposition, { capture: true, passive: true });
  setInterval(reposition, 500);
  addEventListener('resize', reposition, { passive: true });

  const mutations = new MutationObserver(list => {
    if (!active) return;
    for (const m of list) {
      if (m.type === 'attributes') {
        const it = items.get(m.target);
        if (it && it.url !== urlOf(m.target)) {
          hide(it);
          it.url = undefined;
          if (it.near) consider(m.target);
        }
        continue;
      }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'IMG') track(n);
        else n.querySelectorAll?.('img').forEach(track);
      }
      for (const n of m.removedNodes) {
        if (n.nodeType !== 1 || n.tagName === 'HANGUL-SUBS') continue;
        if (n.tagName === 'IMG') untrack(n);
        else n.querySelectorAll?.('img').forEach(untrack);
      }
    }
  });

  async function apply() {
    settings = await msg({ type: 'settings' });
    const want = settings.enabled && !settings.disabledSites.includes(location.hostname);
    if (want === active) return;
    active = want;
    if (active) {
      document.querySelectorAll('img').forEach(track);
      mutations.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    } else {
      mutations.disconnect();
      [...items.keys()].forEach(untrack);
    }
  }

  browser.runtime.onMessage.addListener(m => { if (m.type === 'blocks') update(m); });
  browser.storage.onChanged.addListener(changes => { if (changes.settings) apply(); });
  apply();
})();
