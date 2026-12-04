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
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  /** Barras agrupadas por mês. series: [{name, values[], cls}] */
  function groupedBars(container, labels, series, fmt, fmtShort) {
    container.innerHTML = '';
    const W = Math.max(300, container.clientWidth || 640), H = 220, m = { t: 12, r: 8, b: 28, l: 52 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' }, container);
    const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const y = v => m.t + ih - (v / max) * ih;
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i, yy = y(v);
      el('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: i === 0 ? 'axis' : 'grid' }, svg);
      el('text', { x: m.l - 6, y: yy + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = fmtShort(v);
    }
    const gw = iw / labels.length, bw = Math.min(28, (gw - 14) / series.length - 2);
    labels.forEach((lab, i) => {
      const gx = m.l + i * gw + (gw - (bw + 2) * series.length + 2) / 2;
      series.forEach((s, j) => {
        const v = s.values[i] || 0, h = ih - (y(v) - m.t);
        el('path', { d: barPath(gx + j * (bw + 2), y(v), bw, h, 4), class: 'bar ' + s.cls }, svg);
      });
      const hit = el('rect', { x: m.l + i * gw, y: m.t, width: gw, height: ih, fill: 'transparent' }, svg);
      bindTip(hit, `<b>${lab}</b>` + series.map(ss => `<div><i class="sw ${ss.cls}"></i>${ss.name}: <b>${fmt(ss.values[i] || 0)}</b></div>`).join(''));
      el('text', { x: m.l + i * gw + gw / 2, y: H - 8, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = lab;
    });
    const legend = document.createElement('div'); legend.className = 'legend';
    legend.innerHTML = series.map(s => `<span><i class="sw ${s.cls}"></i>${s.name}</span>`).join('');
    container.appendChild(legend);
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

  /** Lista de categorias com barras horizontais e limite (orçamento). */
  function categoryBars(container, items, fmt, onClick) {
    container.innerHTML = '';
    const max = Math.max(1, ...items.map(i => Math.max(i.value, i.budget || 0)));
    items.forEach(it => {
      const row = document.createElement('button'); row.className = 'catrow'; row.type = 'button';
      const over = it.budget && it.value > it.budget;
      const near = it.budget && !over && it.value > it.budget * 0.85;
      const status = over ? `<span class="status critical">⛔ ${fmt(it.value - it.budget)} acima</span>`
        : near ? `<span class="status warning">⚠️ perto do limite</span>` : '';
      row.innerHTML = `
        <div class="catrow-top"><span>${it.emoji} ${it.name}</span><span class="num">${fmt(it.value)}${it.budget ? ` <small>/ ${fmt(it.budget)}</small>` : ''}</span></div>
        <div class="track"><div class="fill ${over ? 'over' : ''}" style="width:${(it.value / max) * 100}%"></div>
        ${it.budget ? `<div class="limit" style="left:${(it.budget / max) * 100}%"></div>` : ''}</div>
        ${status}`;
      bindTip(row, `<b>${it.name}</b><div>${fmt(it.value)} · ${it.count} lançamento(s)</div>${it.budget ? `<div>Limite: ${fmt(it.budget)}</div>` : ''}`);
      if (onClick) row.addEventListener('click', () => { hideTip(); onClick(it); });
      container.appendChild(row);
    });
  }

  window.Charts = { groupedBars, splitBar, categoryBars, hideTip };
})();
