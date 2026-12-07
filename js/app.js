/* Interface principal. */
(function () {
  const $ = s => document.querySelector(s);
  const D = () => Store.data;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- meses ----------
  const ymOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + k, 1)); };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const monthName = (ym, short) => { const [y, m] = ym.split('-').map(Number); return short ? MESES[m - 1].slice(0, 3) : `${MESES[m - 1]} ${y}`; };
  let month = ymOf(new Date());

  // ---------- dinheiro ----------
  const fmt = v => new Intl.NumberFormat(D().settings.locale || 'pt-BR', { style: 'currency', currency: D().settings.currency || 'BRL', maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 }).format(v || 0);
  const fmt0 = v => new Intl.NumberFormat(D().settings.locale || 'pt-BR', { style: 'currency', currency: D().settings.currency || 'BRL', maximumFractionDigits: 0 }).format(v || 0);
  const fmtExact = v => new Intl.NumberFormat(D().settings.locale || 'pt-BR', { style: 'currency', currency: D().settings.currency || 'BRL' }).format(v || 0);
  const fmtShort = v => { const sym = { BRL: 'R$', EUR: '€', USD: 'US$' }[D().settings.currency] || ''; return v >= 1000 ? `${sym}${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `${sym}${Math.round(v)}`; };
  const sum = (arr, f = x => x.amount) => arr.reduce((a, x) => a + (+f(x) || 0), 0);

  // ---------- cálculos do mês ----------
  const activeIn = (item, ym) => !item.since || item.since <= ym;
  const incomesOf = ym => D().incomes.filter(i => i.recurring ? activeIn(i, ym) && (!i.until || i.until >= ym) : i.month === ym);
  const fixedOf = ym => D().fixed.filter(f => activeIn(f, ym) && (!f.until || f.until >= ym));
  const txOf = ym => D().transactions.filter(t => t.billMonth === ym);
  const savedOf = ym => D().savings.filter(s => s.month === ym);

  function summary(ym) {
    const income = sum(incomesOf(ym)), fixed = sum(fixedOf(ym)), card = sum(txOf(ym)), saved = sum(savedOf(ym));
    return { income, fixed, card, saved, left: income - fixed - card };
  }

  // ---------- navegação ----------
  document.querySelectorAll('.tabbar button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
    Charts.hideTip(); window.scrollTo({ top: 0 });
    if (b.dataset.tab === 'resumo') renderResumo(); // gráficos medem a largura real só com a aba visível
    if (b.dataset.tab === 'analise') renderAnalise();
  }));
  $('#settingsBtn').onclick = () => goTab('ajustes');
  function goTab(name) { document.querySelector(`.tabbar button[data-tab="${name}"]`).click(); }
  $('#prevMonth').onclick = () => { month = addMonths(month, -1); render(); };
  $('#nextMonth').onclick = () => { month = addMonths(month, 1); render(); };
  $('#monthLabel').onclick = () => { month = ymOf(new Date()); render(); };

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2800); }

  // ---------- modal genérico ----------
  function openModal(title, fieldsHTML, onSubmit) {
    const form = $('#modalForm');
    form.innerHTML = `<h3>${title}</h3>${fieldsHTML}<div class="modal-actions"><button value="cancel" class="btn secondary" formnovalidate>Cancelar</button><button value="ok" class="btn">Salvar</button></div>`;
    const dlg = $('#modal');
    form.onsubmit = e => {
      if (e.submitter && e.submitter.value === 'cancel') return;
      const fd = Object.fromEntries(new FormData(form).entries());
      form.querySelectorAll('input[type=checkbox]').forEach(c => fd[c.name] = c.checked);
      onSubmit(fd);
    };
    dlg.showModal();
    const first = form.querySelector('input,select'); if (first) first.focus();
  }
  const catOptions = sel => Cats.CATEGORIES.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.emoji} ${c.name}</option>`).join('');
  const personOptions = sel => [...D().settings.people, 'Nós dois'].map(p => `<option ${p === sel ? 'selected' : ''}>${esc(p)}</option>`).join('');
  const num = v => Importer.parseNumber(v);

  // ================= TETO DA FATURA =================
  const limits = () => D().settings.billLimit || { max: 15000, yellow: 10000, red: 13000 };
  // com "viagem fora do teto", a viagem continua no cartão (pelos pontos), mas é paga pela reserva de viagem
  const travelOut = () => !!limits().excludeTravel;
  const travelOf = ym => sum(txOf(ym).filter(t => t.category === 'viagem'));
  const tetoValue = ym => sum(txOf(ym)) - (travelOut() ? travelOf(ym) : 0);
  function billStatus(v) {
    const L = limits();
    if (L.max && v > L.max) return { key: 'over', icon: '⛔', label: 'Estourou o teto', msg: `Passamos ${fmt(v - L.max)} do teto de ${fmt(L.max)}.` };
    if (L.red && v >= L.red) return { key: 'red', icon: '🔴', label: 'Parem de gastar', msg: `Restam só ${fmt(Math.max(0, L.max - v))} até o teto. Combinado: nada de compras novas no cartão.` };
    if (L.yellow && v >= L.yellow) return { key: 'yellow', icon: '🟡', label: 'Atenção', msg: `Faltam ${fmt(L.red - v)} para o vermelho. Hora de segurar o que não é essencial.` };
    return { key: 'green', icon: '🟢', label: 'Dentro do plano', msg: L.yellow ? `Ainda cabem ${fmt(L.yellow - v)} antes do amarelo · ${fmt(L.max - v)} até o teto.` : '' };
  }
  function meterHTML(v, compact) {
    const L = limits(), st = billStatus(v);
    const credits = -sum(txOf(month).filter(t => t.amount < 0));
    const scale = Math.max(L.max * 1.06, v * 1.03) || 1, pct = x => Math.min(100, x / scale * 100);
    const ticks = [[L.yellow, '🟡 ' + fmtShort(L.yellow)], [L.red, '🔴 ' + fmtShort(L.red)], [L.max, '']].filter(t => t[0]);
    // o teto já aparece no "de R$ X"; embaixo da barra só amarelo e vermelho (o vermelho tem prioridade se colidirem)
    const named = ticks.filter(t => t[1]);
    const labels = named.filter((t, i) => i === named.length - 1 || pct(named[i + 1][0]) - pct(t[0]) > 16);
    return `
      <div class="meter-head">
        <div><div class="meter-label">${compact ? 'Teto da fatura' : 'Fatura de ' + monthName(month)}</div>
        <div class="meter-value">${fmt(v)} <small>de ${fmt(L.max)}${travelOut() ? ' · sem viagem' : ''}</small></div></div>
        <span class="chip ${st.key}">${st.icon} ${st.label}</span>
      </div>
      <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${L.max}" aria-valuenow="${Math.round(v)}" aria-label="Fatura em relação ao teto">
        <div class="zone green" style="left:0;width:${pct(L.yellow)}%"></div>
        <div class="zone yellow" style="left:${pct(L.yellow)}%;width:${pct(L.red) - pct(L.yellow)}%"></div>
        <div class="zone red" style="left:${pct(L.red)}%;width:${pct(L.max) - pct(L.red)}%"></div>
        <div class="meter-fill ${st.key}" style="width:${pct(v)}%"></div>
        ${ticks.map(([t]) => `<div class="tick-mark" style="left:${pct(t)}%"></div>`).join('')}
      </div>
      <div class="meter-ticks">${labels.map(([t, l]) => `<span style="left:${pct(t)}%">${l}</span>`).join('')}</div>
      <p class="meter-msg">${st.msg}</p>
      ${credits ? `<p class="meter-note">↩️ Já descontados ${fmt(credits)} em estornos e créditos.</p>` : ''}
      ${travelOut() && travelOf(month) ? `<p class="meter-note">✈️ Fora do teto: ${fmt(travelOf(month))} de viagem, pagos pela reserva de viagem. Fatura total: ${fmt(sum(txOf(month)))}.</p>` : ''}`;
  }
  function renderBillMeter() {
    const v = tetoValue(month);
    $('#billMeter').innerHTML = meterHTML(v) + `<div id="billHistory"></div>`;
    $('#billMeter').className = 'card bill-card status-' + billStatus(v).key;
    const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)), L = limits();
    Charts.groupedBars($('#billHistory'), months.map(m => monthName(m, true)), [{ name: travelOut() ? 'Fatura sem viagem' : 'Fatura', values: months.map(tetoValue), cls: 's1' }], fmt, fmtShort, {
      height: 170,
      refLines: [{ value: L.max, label: 'Teto', cls: 'max' }, { value: L.red, label: 'Vermelho', cls: 'red' }, { value: L.yellow, label: 'Amarelo', cls: 'yellow' }].filter(r => r.value),
    });
    $('#billMeterCompact').innerHTML = meterHTML(v, true);
    $('#billMeterCompact').className = 'meter-compact status-' + billStatus(v).key;
  }

  // ================= RESUMO =================
  function renderResumo() {
    const s = summary(month);
    const hasAny = D().incomes.length || D().transactions.length || D().fixed.length;
    $('#emptyState').hidden = !!hasAny;

    const hv = $('#heroValue');
    hv.textContent = fmt(s.left);
    hv.className = 'hero-value ' + (s.income ? (s.left < 0 ? 'neg' : 'pos') : '');
    $('#heroLabel').textContent = s.left < 0 ? 'Faltou no mês' : 'Sobra do mês';
    $('#heroSub').textContent = !s.income ? 'Cadastrem a renda para ver quanto sobra.'
      : s.left < 0 ? `Gastamos ${fmt(-s.left)} a mais do que ganhamos 😬`
      : `Renda − fixas − cartão. Dá para guardar ${Math.round(s.left / s.income * 100)}% da renda.`;

    $('#kpiIncome').textContent = fmt(s.income);
    $('#kpiFixed').textContent = fmt(s.fixed);
    $('#kpiCard').textContent = fmt(s.card);
    $('#kpiCardPct').textContent = s.income ? `${Math.round(s.card / s.income * 100)}% da renda` : '';
    $('#kpiSaved').textContent = fmt(s.saved);
    const goal = s.income * D().settings.savingsGoalPct / 100;
    $('#kpiSavedGoal').textContent = goal ? `meta ${fmt(goal)}` : '';

    // alertas
    const alerts = [];
    const prev = summary(addMonths(month, -1));
    if (s.income && s.card / s.income > 0.4) alerts.push(['critical', '⛔', 'Fatura alta', `O cartão está levando ${Math.round(s.card / s.income * 100)}% da renda. Uma referência saudável é até 30%.`]);
    if (prev.card && s.card > prev.card * 1.1) alerts.push(['warning', '⚠️', 'Cartão subiu', `${fmt(s.card - prev.card)} a mais que em ${monthName(addMonths(month, -1), true)} (+${Math.round((s.card / prev.card - 1) * 100)}%).`]);
    if (prev.card && s.card < prev.card * 0.95 && s.card > 0) alerts.push(['good', '✅', 'Bom trabalho!', `Fatura ${fmt(prev.card - s.card)} menor que no mês anterior.`]);
    const overs = budgetItems(month).filter(i => i.budget && i.value > i.budget);
    if (overs.length) alerts.push(['critical', '⛔', 'Acima do limite', overs.map(o => `${o.name} (+${fmt(o.value - o.budget)})`).join(', ')]);
    if (goal && s.left > 0 && s.left < goal) alerts.push(['warning', '🎯', 'Meta de economia', `A sobra (${fmt(s.left)}) não cobre a meta de ${fmt(goal)}. Faltam ${fmt(goal - s.left)}.`]);
    $('#alerts').innerHTML = alerts.map(([cls, ic, t, m]) => `<div class="alert ${cls}"><span>${ic}</span><div><b>${t}</b>${m}</div></div>`).join('');

    // divisão da renda
    Charts.splitBar($('#splitChart'), [
      { label: 'Despesas fixas', value: s.fixed, cls: 's1' },
      { label: 'Cartão', value: s.card, cls: 's2' },
      { label: s.left >= 0 ? 'Sobra' : 'Sobra (negativa)', value: Math.max(0, s.left), cls: 's3' },
    ], s.income, fmt);

    renderBillMeter();
    renderCategories();

    // tendência
    const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
    const sums = months.map(summary);
    Charts.groupedBars($('#trendChart'), months.map(m => monthName(m, true)), [
      { name: 'Renda', values: sums.map(x => x.income), cls: 's1' },
      { name: 'Gastos (fixas + cartão)', values: sums.map(x => x.fixed + x.card), cls: 's2' },
    ], fmt, fmtShort);
    $('#trendTable').innerHTML = `<table><tr><th>Mês</th><th>Renda</th><th>Fixas</th><th>Cartão</th><th>Sobra</th></tr>${months.map((m, i) => `<tr><td>${monthName(m, true)}</td><td>${fmt(sums[i].income)}</td><td>${fmt(sums[i].fixed)}</td><td>${fmt(sums[i].card)}</td><td>${fmt(sums[i].left)}</td></tr>`).join('')}</table>`;

    // parcelas futuras
    const future = installmentsAhead(month, 6);
    const total = sum(future, f => f.value);
    $('#installments').innerHTML = total
      ? `<div class="inst-grid">${future.map(f => `<div class="inst"><span>${monthName(f.month, true)}</span><b>${fmt(f.value)}</b></div>`).join('')}</div>
         <p class="muted" style="margin-top:10px">Total já comprometido nos próximos 6 meses: <b>${fmt(total)}</b>. Evitem novas parcelas até esse número cair.</p>`
      : '<p class="empty-list">Nenhuma parcela futura encontrada 🎉</p>';
  }

  function budgetItems(ym, scope = 'all') {
    const by = {};
    const add = (cat, v) => { (by[cat] = by[cat] || { v: 0, n: 0 }); by[cat].v += v; by[cat].n++; };
    txOf(ym).forEach(t => add(t.category || 'outros', t.amount));
    if (scope === 'all') fixedOf(ym).forEach(f => add(f.category || 'contas', f.amount));
    return Cats.CATEGORIES.map(c => ({ id: c.id, name: c.name, emoji: c.emoji, value: by[c.id]?.v || 0, count: by[c.id]?.n || 0, budget: +D().budgets[c.id] || 0 }));
  }

  // ================= CATEGORIAS =================
  let catScope = 'card';
  document.querySelectorAll('.seg-ctl button').forEach(b => b.addEventListener('click', () => {
    catScope = b.dataset.scope;
    document.querySelectorAll('.seg-ctl button').forEach(x => x.classList.toggle('on', x === b));
    renderCategories();
  }));

  /** Categorias do mês com % do total e média dos 3 meses anteriores (só meses com dados). */
  function categoryItems(ym, scope) {
    const cur = budgetItems(ym, scope);
    const total = sum(cur.filter(i => i.value > 0), i => i.value) || 1;
    const prevMonths = [1, 2, 3].map(k => addMonths(ym, -k)).filter(m => txOf(m).length);
    const prev = prevMonths.map(m => budgetItems(m, scope));
    return cur.map((it, i) => ({
      ...it,
      pct: Math.round(it.value / total * 100),
      avg: prev.length ? sum(prev, p => p[i].value) / prev.length : 0,
      prevValue: prev.length && prevMonths[0] === addMonths(ym, -1) ? prev[0][i].value : 0,
      hasHistory: prev.length > 0,
    }));
  }

  function renderCategories() {
    const items = categoryItems(month, catScope).filter(i => i.value > 0 || i.budget).sort((a, b) => b.value - a.value);
    const spent = items.filter(i => i.value > 0);
    if (!spent.length) { $('#catChart').innerHTML = '<p class="empty-list">Nenhum gasto neste mês ainda.</p>'; $('#catInsight').textContent = ''; return; }
    const top = spent[0], top2 = spent.slice(0, 2);
    const rising = spent.filter(i => i.avg > 0 && i.value > i.avg * 1.25 && i.value - i.avg > 150).sort((a, b) => (b.value - b.avg) - (a.value - a.avg))[0];
    let txt = `<b>${top.emoji} ${top.name}</b> é onde mais gastamos: ${fmt(top.value)} (${top.pct}% do total).`;
    if (top2.length === 2) txt += ` Junto com ${top2[1].name}, são ${top.pct + top2[1].pct}% dos gastos.`;
    if (rising) txt += ` <br>📈 <b>${rising.name}</b> está ${fmt(rising.value - rising.avg)} acima da média dos últimos meses.`;
    $('#catInsight').innerHTML = txt;
    Charts.categoryBars($('#catChart'), items, fmt, it => openCategory(it.id));
  }

  /** Nome "limpo" do estabelecimento para agrupar (sem parcela, sem código). */
  const merchantLabel = d => d.replace(/\s*-?\s*parcela\s*\d+.*$/i, '').replace(/\s+\d{1,2}\s*\/\s*\d{1,2}\s*$/, '').replace(/\s{2,}/g, ' ').trim();

  function openCategory(catId) {
    const c = Cats.byId[catId];
    const it = categoryItems(month, catScope).find(i => i.id === catId);
    const txs = txOf(month).filter(t => t.category === catId);
    const fx = catScope === 'all' ? fixedOf(month).filter(f => (f.category || 'contas') === catId) : [];
    const billTotal = sum(txOf(month));
    // estabelecimentos
    const groups = {};
    txs.forEach(t => { const k = Cats.merchantKey(t.description) || t.description; const g = groups[k] = groups[k] || { name: merchantLabel(t.description), v: 0, n: 0 }; g.v += t.amount; g.n++; });
    fx.forEach(f => { groups['fx' + f.id] = { name: f.description + ' (fixa)', v: f.amount, n: 1 }; });
    const merch = Object.values(groups).sort((a, b) => b.v - a.v);
    const mMax = Math.max(1, ...merch.map(m => m.v));
    const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
    const delta = (a, b) => b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round((a / b - 1) * 100))}%` : '—';
    const biggest = [...txs].sort((a, b) => b.amount - a.amount).slice(0, 6);
    $('#sheetBody').innerHTML = `
      <div class="sheet-head"><h2>${c.emoji} ${c.name}</h2><button class="icon-btn" id="sheetClose" aria-label="Fechar">✕</button></div>
      <div class="sheet-total">${fmt(it.value)}</div>
      <p class="muted">${monthName(month)} · ${catScope === 'card' && billTotal ? `${Math.round(it.value / billTotal * 100)}% da fatura` : `${it.pct}% dos gastos`}</p>
      <div class="kpis compact">
        <div class="kpi"><span>Mês anterior</span><b>${fmt(it.prevValue)}</b><small>${it.prevValue ? delta(it.value, it.prevValue) : ''}</small></div>
        <div class="kpi"><span>Média 3 meses</span><b>${fmt(it.avg)}</b><small>${it.avg ? delta(it.value, it.avg) : ''}</small></div>
        <div class="kpi"><span>Ticket médio</span><b>${fmt(it.count ? it.value / it.count : 0)}</b><small>${it.count} lançamento${it.count === 1 ? '' : 's'}</small></div>
      </div>
      ${it.budget ? `<p class="${it.value > it.budget ? 'warn-line' : 'muted'}">Limite: ${fmt(it.budget)} · ${it.value > it.budget ? `⛔ ${fmt(it.value - it.budget)} acima` : `restam ${fmt(it.budget - it.value)}`}</p>` : ''}
      <h3>Últimos 6 meses</h3>
      <div id="catHistory"></div>
      <h3>Onde mais gastamos</h3>
      <div class="merchants">${merch.slice(0, 8).map(m => `
        <div class="merchant"><div class="catrow-top"><span class="ellipsis">${esc(m.name)}</span><span class="num">${fmt(m.v)}</span></div>
        <div class="track"><div class="fill" style="width:${m.v / mMax * 100}%"></div></div>
        <div class="catrow-meta"><span>${m.n}× · ${Math.round(m.v / (it.value || 1) * 100)}% da categoria</span></div></div>`).join('') || '<p class="empty-list">Sem lançamentos.</p>'}
      </div>
      ${biggest.length ? `<h3>Maiores lançamentos</h3><ul class="txlist">${biggest.map(t => `<li><div class="li-main"><div class="li-title">${esc(t.description)}</div><div class="li-sub">${new Date(t.date + 'T12:00').toLocaleDateString('pt-BR')}</div></div><span class="li-amount">${fmtExact(t.amount)}</span></li>`).join('')}</ul>` : ''}
      <div class="btn-row sheet-actions">
        <button class="btn" id="sheetSeeAll">Ver todos na aba Cartão</button>
        <button class="btn secondary" id="sheetBudget">${it.budget ? 'Mudar limite' : 'Definir limite'}</button>
      </div>`;
    const dlg = $('#sheet');
    dlg.showModal();
    Charts.groupedBars($('#catHistory'), months.map(m => monthName(m, true)), [{ name: c.name, values: months.map(m => budgetItems(m, catScope).find(x => x.id === catId).value), cls: 's1' }], fmt, fmtShort, { height: 160, refLines: it.budget ? [{ value: it.budget, label: 'Limite', cls: 'max' }] : [] });
    $('#sheetClose').onclick = () => dlg.close();
    $('#sheetSeeAll').onclick = () => { dlg.close(); goTab('cartao'); $('#txCatFilter').value = catId; renderCartao(); };
    $('#sheetBudget').onclick = () => { dlg.close(); goTab('metas'); const inp = document.querySelector(`#budgetForm input[data-cat="${catId}"]`); if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); } };
  }
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') e.target.close(); });

  /** Parcelas restantes das compras da fatura mais recente até `ym` (por cartão). */
  function installmentsAhead(ym, n) {
    const out = Array.from({ length: n }, (_, i) => ({ month: addMonths(ym, i + 1), value: 0 }));
    // usa a fatura mais recente <= ym de cada cartão
    const latest = {};
    D().transactions.forEach(t => { if (t.billMonth <= ym && (!latest[t.card] || t.billMonth > latest[t.card])) latest[t.card] = t.billMonth; });
    D().transactions.forEach(t => {
      if (!t.installment || t.billMonth !== latest[t.card]) return;
      const gap = monthsBetween(t.billMonth, ym);
      const remaining = t.installment.total - t.installment.cur - gap;
      for (let k = 1; k <= Math.min(remaining, n); k++) out[k - 1].value += t.amount;
    });
    return out;
  }
  const monthsBetween = (a, b) => { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };

  // ================= CARTÃO =================
  const fileInput = $('#fileInput'), dz = $('#dropzone');
  fileInput.onchange = () => fileInput.files[0] && readStatement(fileInput.files[0]);
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => e.dataTransfer.files[0] && readStatement(e.dataTransfer.files[0]));

  async function readStatement(file, password) {
    const box = $('#importPreview');
    try {
      const buf = await file.arrayBuffer();
      const isPDF = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
      let result;
      if (isPDF) {
        box.hidden = false; box.innerHTML = '<div class="preview-box">⏳ Lendo o PDF…</div>';
        try { result = await Importer.parsePDF(buf, password); }
        catch (err) {
          if (err && err.name === 'PasswordException') return askPdfPassword(file, !!password);
          throw err;
        }
      } else {
        let text = new TextDecoder('utf-8').decode(buf);
        if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(buf); // arquivos antigos de banco
        result = Importer.parseStatement(text, file.name);
        if (!result.rows.length) throw new Error('Nenhum lançamento encontrado no arquivo.');
      }
      showImportPreview(file, result);
    } catch (err) { box.hidden = true; toast('⚠️ ' + (err.message || 'Não foi possível ler o arquivo')); }
  }

  // alguns bancos protegem o PDF com senha (ex.: dígitos do CPF) — quem digita é o próprio usuário
  function askPdfPassword(file, wrong) {
    const box = $('#importPreview');
    box.hidden = false;
    box.innerHTML = `<div class="preview-box">
      <p style="margin:0 0 10px">🔒 <b>${esc(file.name)}</b> está protegido por senha.${wrong ? ' <span class="warn-line">Senha incorreta, tentem de novo.</span>' : ''}<br><small class="muted">Geralmente são os primeiros dígitos do CPF. A senha só é usada para abrir o arquivo aqui e não é guardada.</small></p>
      <form id="pdfPwForm" class="pw-row"><input type="password" id="pdfPw" autocomplete="off" placeholder="Senha do PDF" required><button class="btn">Abrir</button></form></div>`;
    $('#pdfPw').focus();
    $('#pdfPwForm').onsubmit = e => { e.preventDefault(); readStatement(file, $('#pdfPw').value); };
  }

  function showImportPreview(file, { rows, skippedPayments, billMonth, dueInfo, statedTotal, previousBalance, paymentsTotal }) {
    const fromName = file.name.match(/(20\d{2})[-_]?(\d{2})/);
    // parcelas trazem a data da compra original (antiga): para chutar o mês, só compras à vista
    const recent = rows.filter(r => !r.installment && r.amount > 0).map(r => r.date).sort();
    const allDates = rows.map(r => r.date).sort();
    const lastDate = recent.length ? recent[recent.length - 1] : allDates[allDates.length - 1];
    const firstDate = recent.length ? recent[0] : allDates[0];
    const guess = billMonth || (fromName ? `${fromName[1]}-${fromName[2]}` : addMonths(lastDate.slice(0, 7), 1));
    const br = d => d.split('-').reverse().join('/');
    const monthHint = dueInfo
      ? `📅 ${dueInfo.source === 'vencimento' ? 'Vencimento lido no PDF' : 'Estimado pela data de fechamento do PDF'}: <b>${br(dueInfo.date)}</b>`
      : `⚠️ Não encontrei o vencimento no arquivo. Chutei pelo período das compras (${br(firstDate)} a ${br(lastDate)}). <b>Confiram o mês.</b>`;
    rows = rows.map((r, i) => ({ ...r, _i: i, _on: !r.likelyPayment }));
    const credits = rows.filter(r => r.amount < 0).sort((a, b) => a.amount - b.amount);
    const buys = rows.filter(r => r.amount >= 0).sort((a, b) => a.date.localeCompare(b.date));
    const rowHTML = r => `<tr class="${r.likelyPayment ? 'suspect' : ''}">
      <td><input type="checkbox" data-i="${r._i}" ${r._on ? 'checked' : ''} aria-label="Incluir"></td>
      <td>${r.date.slice(8, 10)}/${r.date.slice(5, 7)}</td>
      <td class="pl-desc">${r.amount < 0 ? '↩️ ' : ''}${esc(r.desc)}${r.likelyPayment ? '<br><small>parece pagamento da fatura anterior, não estorno</small>' : ''}</td>
      <td class="${r.amount < 0 ? 'credit' : ''}">${fmtExact(r.amount)}</td></tr>`;
    const cards = [...new Set(D().transactions.map(t => t.card))];
    const box = $('#importPreview');
    box.hidden = false;
    box.innerHTML = `<div class="preview-box">
      <p style="margin:0 0 10px">📄 <b>${esc(file.name)}</b><br><span id="impSummary"></span>
      ${skippedPayments ? `<br><small class="muted">${skippedPayments} pagamento(s) da fatura anterior ignorado(s)${paymentsTotal ? ` · ${fmtExact(paymentsTotal)}` : ''}</small>` : ''}</p>
      <div id="impCheck"></div>
      <details class="table-view" open><summary>Conferir lançamentos (${rows.length}) · desmarquem o que não for desta fatura</summary>
        <div class="preview-list"><table>
          ${credits.length ? `<tr class="pl-group"><td colspan="4">↩️ Estornos e créditos (abatem a fatura)</td></tr>${credits.map(rowHTML).join('')}` : ''}
          <tr class="pl-group"><td colspan="4">🧾 Compras e cobranças</td></tr>${buys.map(rowHTML).join('')}
        </table></div>
      </details>
      <div class="grid2">
        <label class="field">Fatura de (mês de vencimento)<input type="month" id="impMonth" value="${guess}" class="${dueInfo ? '' : 'needs-check'}"></label>
        <label class="field">Cartão<input type="text" id="impCard" list="cardList" value="${esc(cards[0] || 'Cartão principal')}"><datalist id="cardList">${cards.map(c => `<option>${esc(c)}</option>`).join('')}</datalist></label>
      </div>
      <p class="month-hint">${monthHint}</p>
      <div id="impConflict"></div>
      <div class="btn-row"><button class="btn" id="impConfirm">Importar</button><button class="btn secondary" id="impCancel">Cancelar</button></div>
    </div>`;
    function recalc() {
      const on = rows.filter(r => r._on), cr = on.filter(r => r.amount < 0), total = sum(on);
      $('#impSummary').innerHTML = `${on.length} lançamentos · total <b>${fmtExact(total)}</b>` +
        (cr.length ? `<br><small class="muted">${on.length - cr.length} compras ${fmtExact(total - sum(cr))} − ${cr.length} estorno(s)/crédito(s) ${fmtExact(-sum(cr))}</small>` : '');
      if (statedTotal == null) { $('#impCheck').innerHTML = ''; return; }
      const diff = statedTotal - total;
      // resto não pago da fatura anterior (saldo anterior − pagamento) entra no total do banco, mas não é gasto novo
      const carry = previousBalance && paymentsTotal ? Math.round((previousBalance - paymentsTotal) * 100) / 100 : 0;
      if (carry > 0 && Math.abs(diff - carry) < 1) {
        $('#impCheck').innerHTML = `<div class="check-ok">✅ Os gastos conferem. O PDF informa ${fmtExact(statedTotal)} porque inclui ${fmtExact(carry)} que <b>ficou faltando pagar da fatura anterior</b> (saldo de ${fmtExact(previousBalance)} − pagamento de ${fmtExact(paymentsTotal)}). Esse valor não é gasto novo, por isso não entra nas categorias.</div>`;
        return;
      }
      $('#impCheck').innerHTML = Math.abs(diff) < 1
        ? `<div class="check-ok">✅ Confere com o total da fatura no PDF (${fmtExact(statedTotal)}).</div>`
        : `<div class="check-warn">⚠️ O PDF informa ${fmtExact(statedTotal)} e a seleção soma ${fmtExact(total)} (diferença de ${fmtExact(Math.abs(diff))}). ${diff > 0 ? 'Talvez falte algum lançamento (juros, IOF, anuidade) ou um crédito marcado que não é desta fatura.' : 'Talvez algum lançamento marcado não seja desta fatura.'}</div>`;
    }
    recalc();
    // já existe fatura neste mês vinda de outro arquivo? avisa antes de misturar
    const hashOf = t => [t.date, Cats.normalize(t.description || t.desc).trim(), Math.round(t.amount * 100)].join('|');
    function conflict() {
      const m = $('#impMonth').value, existing = txOf(m);
      if (!existing.length) { $('#impConflict').innerHTML = ''; return null; }
      const have = new Set(existing.map(hashOf));
      const same = rows.filter(r => have.has(hashOf(r))).length;
      if (same >= rows.length * 0.6) { $('#impConflict').innerHTML = `<div class="check-ok">Este arquivo parece já ter sido importado em ${monthName(m)}. Os repetidos serão ignorados.</div>`; return null; }
      const files = [...new Set(existing.map(t => t.file).filter(Boolean))];
      $('#impConflict').innerHTML = `<div class="check-warn">⚠️ A fatura de <b>${monthName(m)}</b> já tem ${existing.length} lançamentos${files.length ? ` (de ${files.map(esc).join(', ')})` : ''}. Se este arquivo é de outro mês, troquem o mês acima antes de importar.</div>`;
      return { m, n: existing.length };
    }
    conflict();
    $('#impMonth').addEventListener('change', conflict);
    box.querySelectorAll('input[type=checkbox][data-i]').forEach(cb => cb.addEventListener('change', () => { rows[+cb.dataset.i]._on = cb.checked; recalc(); }));
    $('#impConfirm').onclick = () => {
      const bm = $('#impMonth').value || guess;
      const c = conflict();
      if (c && !confirm(`A fatura de ${monthName(bm)} já tem ${c.n} lançamentos de outro arquivo. Juntar este arquivo nela mesmo assim?`)) return;
      const chosen = rows.filter(r => r._on).map(({ _i, _on, likelyPayment, ...r }) => r);
      const r = Store.importTransactions(chosen, bm, $('#impCard').value.trim() || 'Cartão', file.name);
      box.hidden = true; fileInput.value = '';
      month = bm; render();
      toast(`✅ ${r.added} lançamentos importados${r.dup ? ` · ${r.dup} repetidos ignorados` : ''}`);
    };
    $('#impCancel').onclick = () => { box.hidden = true; fileInput.value = ''; };
  }

  function fillCatFilter() { const cur = $('#txCatFilter').value; $('#txCatFilter').innerHTML = '<option value="">Todas as categorias</option>' + catOptions('').replace(/selected/g, ''); $('#txCatFilter').value = cur; }
  ['#txSearch', '#txCatFilter', '#txSort'].forEach(s => $(s).addEventListener('input', renderCartao));

  function renderCartao() {
    fillCatFilter();
    $('#billMonthLabel').textContent = monthName(month);
    const all = txOf(month);
    $('#billTotal').textContent = fmt(sum(all));
    const cr = all.filter(t => t.amount < 0);
    $('#billCount').textContent = cr.length ? fmt(sum(cr)) : '—';
    $('#billInst').textContent = fmt(sum(all.filter(t => t.installment)));
    $('#clearBillBtn').hidden = !all.length;
    // conferência com o total que o banco informa (Open Finance)
    const bank = OpenFinance.bankTotal(month), fromBank = all.filter(t => t.source === 'openfinance');
    $('#bankCheck').innerHTML = bank == null || !fromBank.length ? '' : Math.abs(bank - sum(all)) < 1
      ? `<div class="check-ok">✅ Confere com o total que o C6 informa para esta fatura (${fmtExact(bank)}).</div>`
      : `<div class="check-warn">ℹ️ O banco informa ${fmtExact(bank)} para esta fatura e aqui somam ${fmtExact(sum(all))}. A diferença pode ser resto da fatura anterior, juros/IOF ou compras ainda pendentes.</div>`;
    const q = Cats.normalize($('#txSearch').value).trim(), cat = $('#txCatFilter').value;
    let list = all.filter(t => (!q || Cats.normalize(t.description).includes(q)) && (!cat || t.category === cat));
    list.sort($('#txSort').value === 'amount' ? (a, b) => b.amount - a.amount : (a, b) => b.date.localeCompare(a.date));
    const multiCard = new Set(all.map(t => t.card)).size > 1;
    $('#txList').innerHTML = list.length ? list.map(t => `
      <li data-id="${t.id}">
        <div class="li-main">
          <div class="li-title">${esc(t.description)}</div>
          <div class="li-sub">${new Date(t.date + 'T12:00').toLocaleDateString('pt-BR')}${t.installment ? `<span class="pill">${t.installment.cur}/${t.installment.total}</span>` : ''}${t.amount < 0 ? '<span class="pill credit">↩️ crédito</span>' : ''}${t.pending ? '<span class="pill pending">⏳ pendente</span>' : ''}${multiCard ? `<span class="pill">${esc(t.card)}</span>` : ''}</div>
          <select class="cat-select" aria-label="Categoria">${catOptions(t.category)}</select>
        </div>
        <span class="li-amount ${t.amount < 0 ? 'neg' : ''}">${fmtExact(t.amount)}</span>
        <button class="li-del" aria-label="Excluir">×</button>
      </li>`).join('')
      : `<li class="empty-list">${all.length ? 'Nada encontrado com esse filtro.' : 'Nenhum lançamento nesta fatura. Importem o arquivo acima ou adicionem manualmente.'}</li>`;
  }
  $('#txList').addEventListener('change', e => {
    if (!e.target.classList.contains('cat-select')) return;
    const id = e.target.closest('li').dataset.id;
    const t = D().transactions.find(x => x.id === id);
    const key = Cats.merchantKey(t.description);
    const similar = D().transactions.filter(o => o.id !== id && Cats.merchantKey(o.description) === key).length;
    // categorias próprias (ex.: compras para os pais) valem só para o lançamento escolhido, nunca para a loja toda
    const apply = Cats.byId[e.target.value]?.custom ? false : similar > 0 ? confirm(`Aplicar "${Cats.byId[e.target.value].name}" também aos outros ${similar} lançamento(s) de "${t.description}" e aos próximos que forem importados?`) : true;
    Store.setCategory(id, e.target.value, apply);
    render();
  });
  $('#txList').addEventListener('click', e => {
    if (!e.target.classList.contains('li-del')) return;
    if (confirm('Excluir este lançamento?')) Store.remove('transactions', e.target.closest('li').dataset.id), render();
  });
  // ---------- histórico de arquivos importados ----------
  function renderImports() {
    const groups = {};
    D().transactions.filter(t => t.source === 'import' && t.card !== 'Cartão de exemplo').forEach(t => {
      const k = t.importId || 'old-' + t.billMonth;
      const g = groups[k] = groups[k] || { key: k, legacy: !t.importId, file: t.file, months: new Set(), n: 0, total: 0, at: t.importedAt || '' };
      g.months.add(t.billMonth); g.n++; g.total += t.amount;
    });
    const list = Object.values(groups).sort((a, b) => [...b.months][0].localeCompare([...a.months][0]) || b.at.localeCompare(a.at));
    $('#importsCard').hidden = !list.length;
    $('#importsList').innerHTML = list.map(g => {
      const m = [...g.months].sort();
      return `<li data-key="${esc(g.key)}">
        <div class="li-main"><div class="li-title">Fatura de ${m.map(x => monthName(x)).join(', ')}</div>
        <div class="li-sub imp-file">${g.legacy ? 'importada antes do registro de arquivos' : '📄 ' + esc(g.file || 'arquivo')} · ${g.n} lançamento${g.n === 1 ? '' : 's'} · ${fmt(g.total)}</div></div>
        <div class="imp-actions">${g.legacy ? '' : '<button class="btn small secondary" data-act="move">Mudar mês</button>'}<button class="btn small secondary" data-act="undo">${g.legacy ? 'Apagar' : 'Desfazer'}</button></div></li>`;
    }).join('');
  }
  const batchOf = key => key.startsWith('old-') ? t => !t.importId && t.source === 'import' && t.billMonth === key.slice(4) : t => t.importId === key;
  $('#importsList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const key = btn.closest('li').dataset.key, inBatch = batchOf(key), txs = D().transactions.filter(inBatch);
    if (btn.dataset.act === 'undo') {
      if (!confirm(`Remover os ${txs.length} lançamentos ${key.startsWith('old-') ? 'importados antes desta atualização na fatura de ' + monthName(key.slice(4)) : 'deste arquivo'}?`)) return;
      D().transactions = D().transactions.filter(t => !inBatch(t)); Store.save(); render(); toast('Importação desfeita');
    } else {
      openModal('Mover arquivo para outro mês', `<p class="muted">${txs.length} lançamentos de ${esc(txs[0]?.file || '')}</p><label class="field">Fatura de (mês de vencimento)<input type="month" name="month" value="${txs[0]?.billMonth || month}" required></label>`, f => {
        txs.forEach(t => t.billMonth = f.month); Store.save(); month = f.month; render(); toast(`Movido para ${monthName(f.month)}`);
      });
    }
  });

  $('#clearBillBtn').onclick = () => {
    const n = txOf(month).length;
    if (!confirm(`Apagar os ${n} lançamentos da fatura de ${monthName(month)}? Útil para importar o arquivo de novo do zero. Não dá para desfazer.`)) return;
    D().transactions = D().transactions.filter(t => t.billMonth !== month); Store.save(); render(); toast('Fatura apagada');
  };
  $('#addTxBtn').onclick = () => openModal('Novo gasto no cartão', `
    <label class="field">Descrição<input name="description" required placeholder="Ex.: Jantar aniversário"></label>
    <label class="field">Valor<input name="amount" required inputmode="decimal" placeholder="0,00"></label>
    <label class="field">Data da compra<input name="date" type="date" required value="${new Date().toISOString().slice(0, 10)}"></label>
    <label class="field">Categoria<select name="category">${catOptions('outros')}</select></label>
    <label class="field">Parcelas (opcional)<input name="parcelas" type="number" min="1" max="48" placeholder="1"></label>`,
  f => {
    const n = Math.max(1, +f.parcelas || 1), total = num(f.amount), per = Math.round(total / n * 100) / 100;
    for (let i = 0; i < n; i++) Store.add('transactions', { date: f.date, description: n > 1 ? `${f.description} ${i + 1}/${n}` : f.description, amount: per, category: f.category, billMonth: addMonths(month, i), card: D().transactions.find(t => t.billMonth === month)?.card || 'Cartão principal', installment: n > 1 ? { cur: i + 1, total: n } : null, source: 'manual' });
    render(); toast(n > 1 ? `Parcelado em ${n}x de ${fmt(per)}` : 'Gasto adicionado');
  });

  // ================= ANÁLISE =================
  let anaN = 6, lastAnalysis = null;
  const isVisible = id => $('#' + id).classList.contains('active');
  const money = html => html.replace(/\{m:(-?[\d.e+-]+)\}/g, (_, v) => fmt0(+v)).replace(/\{mes:(\d{4}-\d{2})\}/g, (_, m) => monthName(m));
  const kshort = v => (Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : String(Math.round(v)));
  const catLabel = id => Cats.byId[id] ? `${Cats.byId[id].emoji} ${Cats.byId[id].name}` : id;
  const plan = () => (D().settings.plan = D().settings.plan || { cuts: {}, pauseInst: true, cancel: {}, target: 'yellow' });
  document.querySelectorAll('#periodCtl button').forEach(b => b.addEventListener('click', () => {
    anaN = +b.dataset.n; document.querySelectorAll('#periodCtl button').forEach(x => x.classList.toggle('on', x === b)); renderAnalise();
  }));

  function renderAnalise() {
    if (!isVisible('tab-analise')) return; // gráficos precisam da largura real
    const r = lastAnalysis = Analysis.analyze(D(), month, anaN, ymOf(new Date()));
    const n = r.dataMonths.length;
    const travelTotal = r.travel.reduce((a, v) => a + v, 0);
    $('#periodLabel').textContent = `${monthName(r.months[0])} a ${monthName(month)} · ${n} fatura${n === 1 ? '' : 's'} com dados` + (r.travelOut ? ` · valores sem viagem (${fmt0(travelTotal)} de viagem no período, fora do teto)` : '');
    if (n < 2) {
      const msg = '<p class="empty-list">Importem pelo menos 2 faturas neste período para a análise aparecer (o ideal são 6 ou mais).</p>';
      ['#anaKpis', '#anaBills', '#heatmap', '#insights', '#recurringList', '#levers', '#planChart', '#planRoadmap'].forEach(sel => $(sel).innerHTML = '');
      $('#anaKpis').innerHTML = msg; $('#planIntro').textContent = ''; return;
    }
    const L = limits();
    const trendPct = r.avgBill ? r.slope / r.avgBill * 100 : 0;
    $('#anaKpis').innerHTML = `
      <div class="kpi"><span>Fatura média</span><b>${fmt0(r.avgBill)}</b><small>por mês</small></div>
      <div class="kpi"><span>Maior fatura</span><b>${fmt0(r.maxBill)}</b><small>${monthName(r.maxMonth)}</small></div>
      <div class="kpi"><span>Tendência</span><b>${Math.abs(trendPct) < 2 ? '≈ estável' : (trendPct > 0 ? '▲ ' : '▼ ') + fmt0(Math.abs(r.slope))}</b><small>${Math.abs(trendPct) < 2 ? 'sem grande variação' : (trendPct > 0 ? 'a mais' : 'a menos') + ' por mês'}</small></div>
      <div class="kpi"><span>Acima do amarelo</span><b>${r.monthsOver.yellow} de ${n}</b><small>${r.monthsOver.red} no vermelho · ${r.monthsOver.max} acima do teto</small></div>`;
    Charts.groupedBars($('#anaBills'), r.months.map(m => monthName(m, true)), [{ name: 'Fatura', values: r.bills, cls: 's1' }], fmt, fmtShort, {
      height: 200, refLines: [{ value: L.max, label: 'Teto', cls: 'max' }, { value: L.red, label: 'Vermelho', cls: 'red' }, { value: L.yellow, label: 'Amarelo', cls: 'yellow' }].filter(x => x.value),
    });
    renderHeatmap(r);
    $('#insights').innerHTML = r.insights.length ? r.insights.map(i => `
      <div class="insight-item sev-${i.sev}"><div class="ins-icon">${i.icon}</div><div>
        <b>${money(i.title)}</b><p>${money(i.text)}</p>${i.action ? `<p class="ins-action">👉 ${i.action}</p>` : ''}</div></div>`).join('')
      : '<p class="empty-list">Nenhum padrão preocupante no período. 🎉</p>';
    renderRecurring(r);
    renderPlan();
  }

  function renderHeatmap(r) {
    const cats = r.categories.slice(0, 10), ms = r.months;
    const maxV = Math.max(1, ...cats.flatMap(c => ms.map(m => c.values[m] || 0)));
    const bucket = v => (v <= 0 ? 0 : Math.min(7, 1 + Math.floor(v / maxV * 7)));
    $('#heatmap').innerHTML = `<table class="heat"><thead><tr><th class="hc-name">Categoria</th>${ms.map(m => `<th>${monthName(m, true)}</th>`).join('')}<th>Média</th><th>Tend.</th></tr></thead><tbody>
      ${cats.map(c => `<tr data-cat="${c.id}"><th class="hc-name">${catLabel(c.id)}</th>${ms.map(m => {
        const has = r.dataMonths.includes(m), v = c.values[m] || 0, over = c.budget && v > c.budget;
        return `<td class="hc b${has ? bucket(v) : 'x'}" data-tip="${has ? `<b>${esc(catLabel(c.id))}</b><div>${monthName(m)}: ${fmt0(v)}</div>${c.budget ? `<div>Limite: ${fmt0(c.budget)}</div>` : ''}` : 'Sem fatura importada'}">${has ? (v ? kshort(v) : '·') : '–'}${over ? '<i class="over-dot">●</i>' : ''}</td>`;
      }).join('')}<td class="hc-avg">${kshort(c.avg)}</td><td class="hc-trend">${c.change == null ? '' : Math.abs(c.change) < 0.1 ? '≈' : (c.change > 0 ? '<b class="up">▲' : '<b>▼') + Math.round(Math.abs(c.change) * 100) + '%</b>'}</td></tr>`).join('')}
    </tbody></table>`;
    $('#heatmap').querySelectorAll('td[data-tip]').forEach(td => Charts.bindTip(td, td.dataset.tip));
    $('#heatmap').querySelectorAll('tr[data-cat]').forEach(tr => tr.addEventListener('click', () => openCategory(tr.dataset.cat)));
  }

  function renderRecurring(r) {
    const p = plan();
    $('#recurringCard').hidden = !r.recurring.length;
    $('#recurringList').innerHTML = r.recurring.map((x, i) => `<li>
      <label class="rec-check"><input type="checkbox" data-rec="${esc(x.name)}" ${p.cancel[x.name] ? 'checked' : ''}> <span class="sr">cancelar</span></label>
      <div class="li-main"><div class="li-title">${esc(x.name)}</div><div class="li-sub">${catLabel(x.category)} · visto em ${x.monthsSeen} meses</div></div>
      <div class="rec-amt"><b>${fmt0(x.monthly)}</b><small>/mês · ${fmt0(x.yearly)}/ano</small></div></li>`).join('');
    $('#recurringList').querySelectorAll('input[data-rec]').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) plan().cancel[cb.dataset.rec] = true; else delete plan().cancel[cb.dataset.rec];
      Store.save(); renderPlan();
    }));
  }

  function planTargetValue() {
    const L = limits(), t = plan().target;
    return t === 'red' ? L.red : t === 'max' ? L.max : L.yellow;
  }

  function renderPlan() {
    const r = lastAnalysis; if (!r || r.dataMonths.length < 2) return;
    const p = plan(), L = limits();
    const next = r.projection[0];
    $('#planIntro').innerHTML = `Se nada mudar, a fatura${r.travelOut ? ' (sem viagem)' : ''} de <b>${monthName(next.month)}</b> deve ficar em torno de <b>${fmt0(next.total)}</b>: ${fmt0(next.committed)} de parcelas já contratadas + ${fmt0(next.variable)} de gastos à vista (${r.baseFromMedian ? 'nível normal dos últimos 12 meses' : 'média recente'})${next.snowball ? ` + ${fmt0(next.snowball)} de novos parcelamentos, se o ritmo continuar` : ''}.`;
    $('#planTarget').innerHTML = [['yellow', `Voltar ao verde: abaixo de ${fmt0(L.yellow)}`], ['red', `Sair do vermelho: abaixo de ${fmt0(L.red)}`], ['max', `Ficar abaixo do teto: ${fmt0(L.max)}`]]
      .filter(([k]) => L[k]).map(([k, l]) => `<option value="${k}" ${p.target === k ? 'selected' : ''}>${l}</option>`).join('');
    $('#pauseInst').checked = p.pauseInst !== false;
    $('#pauseInstNote').innerHTML = r.newInst.perMonthCount >= 0.5
      ? `Hoje vocês começam ~${Math.max(1, Math.round(r.newInst.perMonthCount))} parcelamento${Math.round(r.newInst.perMonthCount) > 1 ? 's' : ''} novo${Math.round(r.newInst.perMonthCount) > 1 ? 's' : ''} por mês, e cada leva soma ${fmt0(r.newInst.perMonthValue)}/mês nas faturas seguintes.`
      : 'Vocês quase não têm feito parcelamentos novos. Ótimo, mantenham assim.';
    $('#levers').innerHTML = r.levers.length ? `<p class="lever-head">Cortes nos gastos à vista <small>(sugestão: voltar ao melhor mês normal, no máximo −30%)</small></p>` + r.levers.map(l => {
      const pct = p.cuts[l.id] ?? l.suggestedPct;
      return `<div class="lever"><div class="lever-top"><span>${catLabel(l.id)}</span><b data-out="${l.id}">−${pct}% · −${fmt0(l.recent * pct / 100)}/mês</b></div>
        <input type="range" min="0" max="60" step="5" value="${pct}" data-lever="${l.id}" aria-label="Corte em ${esc(Cats.byId[l.id]?.name || l.id)}">
        <div class="lever-sub">nível normal ${fmt0(l.recent)}/mês · melhor mês ${fmt0(l.best)}</div></div>`;
    }).join('') : '';
    $('#levers').querySelectorAll('input[data-lever]').forEach(inp => inp.addEventListener('input', () => {
      const l = r.levers.find(x => x.id === inp.dataset.lever);
      plan().cuts[l.id] = +inp.value;
      $(`[data-out="${l.id}"]`).textContent = `−${inp.value}% · −${fmt0(l.recent * inp.value / 100)}/mês`;
      drawPlan();
    }));
    $('#levers').querySelectorAll('input[data-lever]').forEach(inp => inp.addEventListener('change', () => Store.save()));
    drawPlan();
  }

  function currentPlanInput() {
    const r = lastAnalysis, p = plan();
    const cuts = {}; r.levers.forEach(l => cuts[l.id] = p.cuts[l.id] ?? l.suggestedPct);
    const subscriptions = r.recurring.filter(x => p.cancel[x.name]).reduce((a, x) => a + x.monthly, 0);
    return { cuts, subscriptions, pauseInst: p.pauseInst !== false };
  }

  function drawPlan() {
    const r = lastAnalysis, target = planTargetValue();
    const sim = Analysis.simulate(r, currentPlanInput());
    Charts.groupedBars($('#planChart'), sim.map(x => monthName(x.month, true)), [
      { name: 'Se nada mudar', values: sim.map(x => x.total), cls: 's2' },
      { name: 'Com o plano', values: sim.map(x => x.planned), cls: 's1' },
    ], fmt, fmtShort, { height: 210, refLines: [{ value: target, label: 'Meta', cls: 'yellow' }] });
    const hit = sim.find(x => x.planned <= target);
    const saving = sim[0].total - sim[0].planned;
    const head = hit
      ? `<div class="check-ok">🎯 Com este plano, a fatura fica abaixo da meta a partir de <b>${monthName(hit.month)}</b>. Economia de ~${fmt0(saving)} já na próxima fatura, ~${fmt0(sum(sim, x => x.total - x.planned))} em 6 meses.</div>`
      : `<div class="check-warn">Com este plano a fatura cai ~${fmt0(saving)} por mês, mas ainda não chega na meta nos próximos 6 meses (faltam ~${fmt0(sim[5].planned - target)} em ${monthName(sim[5].month)}). Aumentem os cortes ou escolham uma meta intermediária.</div>`;
    $('#planRoadmap').innerHTML = head + `<ul class="roadmap">${sim.slice(0, 3).map(x => {
      const st = billStatus(x.planned);
      return `<li><span class="rm-month">${monthName(x.month)}</span><span class="rm-vals"><s>${fmt0(x.total)}</s> → <b>${fmt0(x.planned)}</b></span><span class="chip ${st.key}">${st.icon} ${st.label}</span><small>${fmt0(x.committed)} já são parcelas contratadas</small></li>`;
    }).join('')}</ul>`;
  }

  $('#planTarget').addEventListener('change', e => { plan().target = e.target.value; Store.save(); drawPlan(); });
  $('#pauseInst').addEventListener('change', e => { plan().pauseInst = e.target.checked; Store.save(); drawPlan(); });
  $('#applyPlan').onclick = () => {
    const r = lastAnalysis; if (!r) return;
    const { cuts } = currentPlanInput();
    const items = r.levers.filter(l => cuts[l.id] > 0).map(l => ({ id: l.id, value: Math.ceil((l.recent * (1 - cuts[l.id] / 100) + l.inst) / 50) * 50 }));
    if (!items.length) return toast('Nenhum corte definido no plano');
    if (!confirm('Definir estes limites mensais?\n\n' + items.map(i => `${Cats.byId[i.id].name}: ${fmt0(i.value)}`).join('\n') + '\n\n(o limite inclui as parcelas que já existem na categoria)')) return;
    items.forEach(i => D().budgets[i.id] = i.value); Store.save(); render(); toast('✅ Limites atualizados. O Resumo vai avisar quando chegarem perto.');
  };

  // ================= RENDA & FIXAS =================
  function renderRenda() {
    const inc = incomesOf(month);
    $('#incomeList').innerHTML = inc.length ? inc.map(i => `<li data-id="${i.id}" data-list="incomes">
      <div class="li-main"><div class="li-title">${esc(i.description)}</div><div class="li-sub">${esc(i.person)} · ${i.recurring ? 'todo mês' : 'só ' + monthName(i.month, true)}</div></div>
      <span class="li-amount">${fmt(i.amount)}</span><button class="li-del" aria-label="Remover">×</button></li>`).join('')
      : '<li class="empty-list">Nenhuma renda cadastrada para este mês.</li>';
    $('#incomeTotal').textContent = fmt(sum(inc));
    const fx = fixedOf(month);
    $('#fixedList').innerHTML = fx.length ? fx.map(f => `<li data-id="${f.id}" data-list="fixed">
      <div class="li-main"><div class="li-title">${Cats.byId[f.category]?.emoji || ''} ${esc(f.description)}</div><div class="li-sub">${f.dueDay ? 'vence dia ' + f.dueDay : ''}${f.person ? ' · ' + esc(f.person) : ''}</div></div>
      <span class="li-amount">${fmt(f.amount)}</span><button class="li-del" aria-label="Remover">×</button></li>`).join('')
      : '<li class="empty-list">Nenhuma despesa fixa cadastrada.</li>';
    $('#fixedTotal').textContent = fmt(sum(fx));
  }
  // remover recorrente = encerra a partir deste mês (mantém histórico)
  ['#incomeList', '#fixedList', '#savingList'].forEach(sel => $(sel).addEventListener('click', e => {
    if (!e.target.classList.contains('li-del')) return;
    const li = e.target.closest('li'), list = li.dataset.list, item = D()[list].find(x => x.id === li.dataset.id);
    if (!item) return;
    const recurring = list === 'fixed' || (list === 'incomes' && item.recurring);
    if (recurring && item.since && item.since < month) {
      if (!confirm(`Encerrar "${item.description}" a partir de ${monthName(month)}? Os meses anteriores continuam com o valor.`)) return;
      Store.update(list, item.id, { until: addMonths(month, -1) });
    } else if (confirm('Remover?')) Store.remove(list, item.id);
    render();
  }));
  $('#addIncomeBtn').onclick = () => openModal('Nova renda', `
    <label class="field">De quem<select name="person">${personOptions(D().settings.people[0])}</select></label>
    <label class="field">Descrição<input name="description" required value="Salário"></label>
    <label class="field">Valor líquido<input name="amount" required inputmode="decimal" placeholder="0,00"></label>
    <label class="check"><input type="checkbox" name="recurring" checked> Repete todo mês</label>`,
  f => { Store.add('incomes', { person: f.person, description: f.description, amount: num(f.amount), recurring: f.recurring, since: month, month }); render(); });
  $('#addFixedBtn').onclick = () => openModal('Nova despesa fixa', `
    <label class="field">Descrição<input name="description" required placeholder="Ex.: Aluguel"></label>
    <label class="field">Valor mensal<input name="amount" required inputmode="decimal" placeholder="0,00"></label>
    <label class="field">Categoria<select name="category">${catOptions('contas')}</select></label>
    <label class="field">Dia do vencimento<input name="dueDay" type="number" min="1" max="31"></label>
    <label class="field">Quem paga<select name="person">${personOptions('Nós dois')}</select></label>`,
  f => { Store.add('fixed', { description: f.description, amount: num(f.amount), category: f.category, dueDay: +f.dueDay || null, person: f.person, since: month }); render(); });

  // ================= METAS =================
  function renderMetas() {
    const st = D().settings;
    const L = limits();
    $('#limitYellow').value = L.yellow || ''; $('#limitRed').value = L.red || ''; $('#limitMax').value = L.max || '';
    $('#limitPreview').innerHTML = `<div class="meter-compact status-${billStatus(tetoValue(month)).key}">${meterHTML(tetoValue(month), true)}</div>`;
    $('#excludeTravel').checked = travelOut();
    $('#goalPct').value = st.savingsGoalPct; $('#goalPctOut').textContent = ` ${st.savingsGoalPct}% · ${fmt(summary(month).income * st.savingsGoalPct / 100)}/mês`;
    $('#targetName').value = st.savingsTargetName || ''; $('#targetValue').value = st.savingsTarget || '';
    const totalSaved = sum(D().savings);
    const target = +st.savingsTarget || 0;
    const avg = (() => { const ms = Array.from({ length: 3 }, (_, i) => sum(savedOf(addMonths(month, -i)))); return sum(ms, x => x) / 3; })();
    $('#targetProgress').innerHTML = target ? `
      <div class="row-between" style="margin:0"><span>${esc(st.savingsTargetName || 'Objetivo')}</span><b>${fmt(totalSaved)} de ${fmt(target)}</b></div>
      <div class="progress"><div style="width:${Math.min(100, totalSaved / target * 100)}%"></div></div>
      <p class="muted" style="margin:6px 0 0">${totalSaved >= target ? '🎉 Objetivo alcançado!' : avg > 0 ? `No ritmo atual (${fmt(avg)}/mês) faltam cerca de ${Math.ceil((target - totalSaved) / avg)} meses.` : 'Registrem quanto guardaram para ver a previsão.'}</p>` : '';
    const sv = [...D().savings].sort((a, b) => b.month.localeCompare(a.month));
    $('#savingList').innerHTML = sv.length ? sv.map(s => `<li data-id="${s.id}" data-list="savings"><div class="li-main"><div class="li-title">${esc(s.note || 'Guardado')}</div><div class="li-sub">${monthName(s.month)}</div></div><span class="li-amount">${fmt(s.amount)}</span><button class="li-del" aria-label="Remover">×</button></li>`).join('')
      : '<li class="empty-list">Ainda nada registrado. Cada real guardado conta! 💪</li>';
    $('#budgetForm').innerHTML = Cats.CATEGORIES.map(c => `<label class="field">${c.emoji} ${c.name}<input type="number" inputmode="decimal" min="0" step="50" data-cat="${c.id}" value="${D().budgets[c.id] || ''}" placeholder="sem limite"></label>`).join('');
  }
  $('#excludeTravel').addEventListener('change', e => { D().settings.billLimit = { ...limits(), excludeTravel: e.target.checked }; Store.save(); render(); toast(e.target.checked ? 'Viagem fora do teto' : 'Viagem conta no teto'); });
  ['#limitYellow', '#limitRed', '#limitMax'].forEach(sel => $(sel).addEventListener('change', () => {
    const y = +$('#limitYellow').value || 0, r = +$('#limitRed').value || 0, m = +$('#limitMax').value || 0;
    if (!m) return toast('Definam o teto máximo');
    if ((y && r && y >= r) || (r && r > m) || (y && y > m)) return toast('⚠️ Use: amarelo < vermelho ≤ teto');
    D().settings.billLimit = { ...limits(), yellow: y, red: r, max: m }; Store.save(); render(); toast('Teto salvo');
  }));
  $('#goalPct').oninput = e => { D().settings.savingsGoalPct = +e.target.value; Store.save(); render(); };
  $('#targetName').onchange = e => { D().settings.savingsTargetName = e.target.value; Store.save(); render(); };
  $('#targetValue').onchange = e => { D().settings.savingsTarget = +e.target.value || 0; Store.save(); render(); };
  $('#budgetForm').addEventListener('change', e => { const c = e.target.dataset.cat; if (!c) return; const v = +e.target.value; if (v > 0) D().budgets[c] = v; else delete D().budgets[c]; Store.save(); toast('Limite salvo'); renderResumo(); });
  $('#addSavingBtn').onclick = () => openModal('Quanto guardamos', `
    <label class="field">Mês<input type="month" name="month" value="${month}" required></label>
    <label class="field">Valor<input name="amount" required inputmode="decimal" placeholder="0,00"></label>
    <label class="field">Onde / observação<input name="note" placeholder="Ex.: CDB, poupança, caixinha"></label>`,
  f => { Store.add('savings', { month: f.month, amount: num(f.amount), note: f.note }); render(); toast('💚 Registrado!'); });

  // ================= AJUSTES =================
  function renderAjustes() {
    const st = D().settings;
    const custom = st.customCategories || [];
    $('#customCats').innerHTML = custom.length ? custom.map(c => {
      const n = D().transactions.filter(t => t.category === c.id);
      return `<li data-id="${esc(c.id)}"><div class="li-main"><div class="li-title">${esc(c.emoji || '🏷️')} ${esc(c.name)}</div><div class="li-sub">${n.length} lançamento${n.length === 1 ? '' : 's'} · ${fmt(sum(n))}</div></div><button class="li-del" aria-label="Remover categoria">×</button></li>`;
    }).join('') : '<li class="empty-list">Nenhuma categoria própria ainda.</li>';
    $('#person1').value = st.people[0]; $('#person2').value = st.people[1]; $('#currency').value = st.currency;
  }
  $('#addCatForm').onsubmit = e => {
    e.preventDefault();
    const name = $('#newCatName').value.trim(); if (!name) return;
    Store.addCategory(name, $('#newCatEmoji').value.trim() || '🏷️');
    $('#newCatName').value = ''; $('#newCatEmoji').value = ''; render(); toast(`Categoria "${name}" criada`);
  };
  $('#customCats').addEventListener('click', e => {
    if (!e.target.classList.contains('li-del')) return;
    const id = e.target.closest('li').dataset.id, c = Cats.byId[id];
    if (!confirm(`Remover a categoria "${c.name}"? Os lançamentos dela voltam para Outros.`)) return;
    Store.removeCategory(id); render();
  });
  $('#person1').onchange = e => { renamePerson(0, e.target.value); };
  $('#person2').onchange = e => { renamePerson(1, e.target.value); };
  function renamePerson(i, name) {
    const old = D().settings.people[i]; name = name.trim() || old;
    D().settings.people[i] = name;
    D().incomes.forEach(x => { if (x.person === old) x.person = name; });
    D().fixed.forEach(x => { if (x.person === old) x.person = name; });
    Store.save(); render();
  }
  $('#currency').onchange = e => { D().settings.currency = e.target.value; D().settings.locale = e.target.value === 'BRL' ? 'pt-BR' : e.target.value === 'EUR' ? 'de-AT' : 'en-US'; Store.save(); render(); };
  $('#exportBtn').onclick = async () => {
    const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
    const name = `financas-a-dois-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Backup Finanças a Dois' }); return; } catch { /* cancelado */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
  };
  [['#importMerge', 'merge'], ['#importReplace', 'replace']].forEach(([sel, mode]) => $(sel).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (mode === 'replace' && !confirm('Substituir TODOS os dados deste aparelho pelos do arquivo?')) return;
    try { Store.importJSON(await f.text(), mode); render(); toast('✅ Dados importados'); } catch (err) { toast('⚠️ ' + err.message); }
    e.target.value = '';
  });
  $('#resetBtn').onclick = () => { if (confirm('Apagar tudo? Façam um backup antes. Isso não pode ser desfeito.')) { Store.reset(); render(); } };
  $('#loadDemo').onclick = () => { Demo.load(ymOf(new Date())); month = ymOf(new Date()); render(); toast('Dados de exemplo carregados — apaguem em Ajustes quando quiserem'); };

  // ================= FATURA AUTOMÁTICA (Open Finance) =================
  const ago = iso => {
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    return min < 2 ? 'agora há pouco' : min < 60 ? `há ${min} min` : min < 48 * 60 ? `há ${Math.round(min / 60)} h` : `em ${new Date(iso).toLocaleDateString('pt-BR')}`;
  };
  function renderOF() {
    const c = OpenFinance.config, last = c.last;
    $('#ofToken').value = c.token || '';
    $('#ofCardName').value = c.card || OpenFinance.defaultCard();
    $('#ofCardList').innerHTML = [...new Set(D().transactions.map(t => t.card).filter(x => x && x !== 'Cartão de exemplo'))].map(x => `<option>${esc(x)}</option>`).join('');
    $('#ofStart').value = c.startMonth || OpenFinance.defaultStartMonth();
    $('#ofForget').hidden = !c.token;
    $('#ofSave').textContent = c.token ? 'Salvar e buscar agora' : 'Conectar e buscar agora';
    let info = '';
    if (last) {
      const days = last.consentExpiresAt ? Math.ceil((new Date(last.consentExpiresAt) - Date.now()) / 864e5) : null;
      info += `<div class="check-ok">🔄 Última busca ${ago(last.at)}${last.institutions && last.institutions.length ? ` · ${last.institutions.map(esc).join(', ')}` : ''}: ${last.added} novo(s), ${last.updated} atualizado(s)${last.removed ? `, ${last.removed} removido(s)` : ''}.${last.skippedMonths && last.skippedMonths.length ? `<br><small>Faturas já importadas por arquivo não foram mexidas: ${last.skippedMonths.map(m => monthName(m)).join(', ')}.</small>` : ''}</div>`;
      if (days != null && days <= 30) info += `<div class="check-warn">⚠️ A autorização do Open Finance ${days <= 0 ? '<b>venceu</b>' : `vence em <b>${days} dia(s)</b>`}. Renovem no meu.pluggy.ai e depois em Demo → Connect Account → MeuPluggy no dashboard da Pluggy.</div>`;
      (last.problems || []).forEach(p => { info += `<div class="check-warn">⚠️ ${esc(p)}</div>`; });
      const d = last.diag;
      if (d) {
        const br = x => x ? x.split('-').reverse().join('/') : '—';
        const why = !d.accounts.length ? 'O banco não compartilhou nenhuma conta. Confiram no meu.pluggy.ai se o C6 terminou de conectar.'
          : !d.cards ? 'O banco compartilhou contas, mas nenhum cartão de crédito. No meu.pluggy.ai, reconectem o C6 autorizando também "cartão de crédito".'
          : !d.received ? 'O cartão apareceu, mas sem lançamentos ainda. Na primeira conexão o Meu Pluggy pode levar algumas horas para trazer o histórico.'
          : !last.added && !last.updated && d.before ? `Tudo o que veio é de faturas anteriores a ${monthName(last.startMonth)}, que vocês já importaram por arquivo.` : '';
        info += `<details class="of-help"${why ? ' open' : ''}><summary>O que o banco mandou</summary><p class="muted" style="margin:6px 0 0">
          Contas: ${d.accounts.length ? d.accounts.map(esc).join(', ') : 'nenhuma'} · cartões: ${d.cards}<br>
          Lançamentos recebidos: ${d.received} (último em ${br(d.lastDate)}) · de faturas anteriores: ${d.before} · datas futuras: ${d.future} · pagamentos ignorados: ${last.payments || 0}<br>
          Faturas informadas: ${d.billMonths.length ? d.billMonths.map(m => monthName(m, true) + '/' + m.slice(2, 4)).join(', ') : 'nenhuma'}${d.itemStatus.filter(Boolean).length ? ` · conexão: ${d.itemStatus.map(esc).join(', ')}` : ''}</p>
          ${why ? `<p style="margin:6px 0 0">👉 ${why}</p>` : ''}</details>`;
      }
    }
    if (c.error) info += `<div class="check-warn">⚠️ Última tentativa falhou: ${esc(c.error)}</div>`;
    $('#ofInfo').innerHTML = info;
    const st = $('#ofStatus');
    st.hidden = !c.token;
    if (c.token) st.innerHTML = `<span>🔄 Fatura automática (C6) · ${last ? 'atualizada ' + ago(last.at) : 'ainda não buscada'}</span><button class="btn small secondary" id="ofNow">Atualizar</button>`;
  }
  async function runSync(silent) {
    const btns = ['#ofSave', '#ofNow'].map(s => $(s)).filter(Boolean);
    btns.forEach(b => { b.disabled = true; b.dataset.label = b.textContent; b.textContent = 'Buscando…'; });
    try {
      const r = await OpenFinance.sync();
      OpenFinance.configure({ error: null });
      render();
      if (!silent || r.added || r.removed) toast(r.added || r.updated || r.removed ? `🔄 Fatura atualizada: ${r.added} novo(s)${r.updated ? `, ${r.updated} atualizado(s)` : ''}${r.removed ? `, ${r.removed} removido(s)` : ''}` : '🔄 Nada novo no cartão');
    } catch (e) {
      OpenFinance.configure({ error: e.message });
      render();
      if (!silent) toast('⚠️ ' + e.message);
    } finally { btns.forEach(b => { b.disabled = false; if (b.textContent === 'Buscando…') b.textContent = b.dataset.label; }); }
  }
  $('#ofForm').onsubmit = e => {
    e.preventDefault();
    const token = $('#ofToken').value.trim();
    if (!token) { toast('Digitem o código de acesso'); return; }
    OpenFinance.configure({ token, card: $('#ofCardName').value.trim() || OpenFinance.defaultCard(), startMonth: $('#ofStart').value || OpenFinance.defaultStartMonth() });
    runSync(false);
  };
  $('#ofForget').onclick = () => {
    if (!confirm('Desconectar a fatura automática neste aparelho? Os lançamentos que já vieram continuam aqui.')) return;
    OpenFinance.forget(); render(); toast('Fatura automática desconectada neste aparelho');
  };
  $('#ofStatus').addEventListener('click', e => { if (e.target.id === 'ofNow') runSync(false); });

  // ---------- render geral ----------
  function render() {
    $('#monthLabel').textContent = monthName(month);
    renderResumo(); renderCartao(); renderImports(); renderAnalise(); renderRenda(); renderMetas(); renderAjustes(); renderOF();
  }
  render();
  if (OpenFinance.due() && navigator.onLine !== false) runSync(true);
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { renderResumo(); renderAnalise(); }, 150); });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
