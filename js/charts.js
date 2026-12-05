/* Gráficos em SVG puro (sem bibliotecas) com tooltip ao passar o dedo/mouse. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  let tip;
  function tooltip() {
    if (!tip) { tip = document.createElement('div'); tip.className = 'tooltip'; tip.setAttribute('role', 'status'); document.body.appendChild(tip); }
    return tip;
  }
  function showTip(evt, html) {
    const t = tooltip(); t.innerHTML = html; t.style.opacity = 1;
    const x = (evt.touches ? evt.touches[0].clientX : evt.clientX), y = (evt.touches ? evt.touches[0].clientY : evt.clientY);
    const w = t.offsetWidth;
    t.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px';
    t.style.top = (y - t.offsetHeight - 14) + 'px';
  }
  function hideTip() { if (tip) tip.style.opacity = 0; }
  window.addEventListener('scroll', hideTip, { passive: true });

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function bindTip(node, html) {
    node.addEventListener('mousemove', e => showTip(e, html));
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('touchstart', e => showTip(e, html), { passive: true });
  }
  // barra com topo arredondado (4px) e base reta
  function barPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    if (h <= 0) return '';
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(s => n <= s) || 10) * p;
  }

  /** Barras agrupadas por mês. series: [{name, values[], cls}] */
  function groupedBars(container, labels, series, fmt, fmtShort, opts) {
    opts = opts || {};
    const refs = opts.refLines || [];
    container.innerHTML = '';
    const W = Math.max(300, container.clientWidth || 640), H = opts.height || 220, m = { t: 12, r: refs.length ? 62 : 8, b: 28, l: 52 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' }, container);
    // passo redondo (1, 2, 2,5 ou 5 × 10ⁿ) e eixo que termina num múltiplo dele
    const top = Math.max(1, ...series.flatMap(s => s.values), ...refs.map(r => r.value));
    const raw = top / 4, pw = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(x => x * pw).find(x => x >= raw);
    const nTicks = Math.ceil(top / step), max = nTicks * step;
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const y = v => m.t + ih - (v / max) * ih;
    for (let i = 0; i <= nTicks; i++) {
      const v = step * i, yy = y(v);
      el('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: i === 0 ? 'axis' : 'grid' }, svg);
      el('text', { x: m.l - 6, y: yy + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = fmtShort(v);
    }
    const gw = iw / labels.length, bw = Math.max(5, Math.min(28, (gw * 0.68) / series.length - (series.length > 1 ? 2 : 0)));
    const every = gw < 22 ? 3 : gw < 30 ? 2 : 1; // muitos meses numa tela estreita: rótulo sim, rótulo não
    labels.forEach((lab, i) => {
      const gx = m.l + i * gw + (gw - (bw + 2) * series.length + 2) / 2;
      series.forEach((s, j) => {
        const v = s.values[i] || 0, h = ih - (y(v) - m.t);
        el('path', { d: barPath(gx + j * (bw + 2), y(v), bw, h, 4), class: 'bar ' + s.cls }, svg);
      });
      const hit = el('rect', { x: m.l + i * gw, y: m.t, width: gw, height: ih, fill: 'transparent' }, svg);
      bindTip(hit, `<b>${lab}</b>` + series.map(ss => `<div><i class="sw ${ss.cls}"></i>${ss.name}: <b>${fmt(ss.values[i] || 0)}</b></div>`).join(''));
      if (i % every === (labels.length - 1) % every) el('text', { x: m.l + i * gw + gw / 2, y: H - 8, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = lab;
    });
    // linhas de referência (ex.: teto da fatura) com rótulo à direita
    let lastY = -99;
    [...refs].sort((a, b) => b.value - a.value).forEach(r => {
      const yy = y(r.value);
      el('line', { x1: m.l, x2: W - m.r + 4, y1: yy, y2: yy, class: 'ref ' + (r.cls || '') }, svg);
      const ly = Math.max(yy + 4, lastY + 13); lastY = ly;
      el('text', { x: W - m.r + 8, y: ly, class: 'ref-label' }, svg).textContent = r.label;
    });
    if (series.length > 1) {
      const legend = document.createElement('div'); legend.className = 'legend';
      legend.innerHTML = series.map(s => `<span><i class="sw ${s.cls}"></i>${s.name}</span>`).join('');
      container.appendChild(legend);
    }
  }

  /** Barra única dividida: para onde vai a renda. parts: [{label, value, cls}] */
  function splitBar(container, parts, total, fmt) {
    container.innerHTML = '';
    const bar = document.createElement('div'); bar.className = 'split';
    const sum = Math.max(total, parts.reduce((a, p) => a + Math.max(0, p.value), 0)) || 1;
    parts.forEach(p => {
      if (p.value <= 0) return;
      const seg = document.createElement('div');
      seg.className = 'seg ' + p.cls; seg.style.flexGrow = p.value / sum;
      const pct = Math.round(p.value / sum * 100);
      if (pct >= 12) seg.textContent = pct + '%';
      bindTip(seg, `<b>${p.label}</b><div>${fmt(p.value)} · ${pct}%</div>`);
      bar.appendChild(seg);
    });
    container.appendChild(bar);
    const legend = document.createElement('div'); legend.className = 'legend';
    legend.innerHTML = parts.map(p => `<span><i class="sw ${p.cls}"></i>${p.label} <b>${fmt(Math.max(0, p.value))}</b></span>`).join('');
    container.appendChild(legend);
  }

  /** Ranking de categorias: barra horizontal, % do total, variação vs média e limite. */
  function categoryBars(container, items, fmt, onClick) {
    container.innerHTML = '';
    const max = Math.max(1, ...items.map(i => Math.max(i.value, i.budget || 0)));
    items.forEach((it, idx) => {
      const row = document.createElement('button'); row.className = 'catrow'; row.type = 'button';
      const over = it.budget && it.value > it.budget;
      const near = it.budget && !over && it.value > it.budget * 0.85;
      const status = over ? `<span class="status critical">⛔ ${fmt(it.value - it.budget)} acima do limite</span>`
        : near ? `<span class="status warning">⚠️ perto do limite</span>` : '';
      let trend = '';
      if (it.avg > 0 && it.value > 0) {
        const d = Math.round((it.value / it.avg - 1) * 100);
        trend = Math.abs(d) < 5 ? '≈ média' : d > 0 ? `<b class="${d >= 25 ? 'up' : ''}">▲ ${d}%</b> vs média` : `▼ ${-d}% vs média`;
      } else if (it.value > 0 && it.avg === 0 && it.hasHistory) trend = 'novo este mês';
      row.innerHTML = `
        <div class="catrow-top"><span class="catname"><span class="rank">${idx + 1}</span>${it.emoji} ${it.name}</span><span class="num">${fmt(it.value)}${it.budget ? ` <small>/ ${fmt(it.budget)}</small>` : ''}</span></div>
        <div class="track"><div class="fill ${over ? 'over' : ''}" style="width:${(it.value / max) * 100}%"></div>
        ${it.budget ? `<div class="limit" style="left:${(it.budget / max) * 100}%"></div>` : ''}</div>
        <div class="catrow-meta"><span>${it.pct}% do total · ${it.count} lançamento${it.count === 1 ? '' : 's'}</span><span>${trend}</span></div>
        ${status}`;
      if (onClick) row.addEventListener('click', () => { hideTip(); onClick(it); });
      container.appendChild(row);
    });
  }

  window.Charts = { bindTip, groupedBars, splitBar, categoryBars, hideTip };
})();
