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
  }));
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

    // categorias
    const items = budgetItems(month).filter(i => i.value > 0 || i.budget).sort((a, b) => b.value - a.value);
    if (items.length) Charts.categoryBars($('#catChart'), items, fmt, it => { goTab('cartao'); $('#txCatFilter').value = it.id; renderCartao(); });
    else $('#catChart').innerHTML = '<p class="empty-list">Nenhum gasto neste mês ainda.</p>';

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

  function budgetItems(ym) {
    const by = {};
    const add = (cat, v) => { (by[cat] = by[cat] || { v: 0, n: 0 }); by[cat].v += v; by[cat].n++; };
    txOf(ym).forEach(t => add(t.category || 'outros', t.amount));
    fixedOf(ym).forEach(f => add(f.category || 'contas', f.amount));
    return Cats.CATEGORIES.map(c => ({ id: c.id, name: c.name, emoji: c.emoji, value: by[c.id]?.v || 0, count: by[c.id]?.n || 0, budget: +D().budgets[c.id] || 0 }));
  }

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
  let pendingImport = null;
  const fileInput = $('#fileInput'), dz = $('#dropzone');
  fileInput.onchange = () => fileInput.files[0] && readStatement(fileInput.files[0]);
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => e.dataTransfer.files[0] && readStatement(e.dataTransfer.files[0]));

  async function readStatement(file) {
    try {
      const buf = await file.arrayBuffer();
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); // arquivos antigos de banco
      const { rows, skippedPayments } = Importer.parseStatement(text, file.name);
      if (!rows.length) throw new Error('Nenhum lançamento encontrado no arquivo.');
      const fromName = file.name.match(/(20\d{2})[-_]?(\d{2})/);
      const lastDate = rows.map(r => r.date).sort().pop();
      const guess = fromName ? `${fromName[1]}-${fromName[2]}` : addMonths(lastDate.slice(0, 7), 1);
      pendingImport = rows;
      const cards = [...new Set(D().transactions.map(t => t.card))];
      $('#importPreview').hidden = false;
      $('#importPreview').innerHTML = `<div class="preview-box">
        <p style="margin:0 0 10px">📄 <b>${esc(file.name)}</b><br>${rows.length} lançamentos · total <b>${fmt(sum(rows))}</b>
        ${skippedPayments ? `<br><small class="muted">${skippedPayments} pagamento(s) de fatura ignorado(s)</small>` : ''}</p>
        <div class="grid2">
          <label class="field">Fatura de (mês de vencimento)<input type="month" id="impMonth" value="${guess}"></label>
          <label class="field">Cartão<input type="text" id="impCard" list="cardList" value="${esc(cards[0] || 'Cartão principal')}"><datalist id="cardList">${cards.map(c => `<option>${esc(c)}</option>`).join('')}</datalist></label>
        </div>
        <div class="btn-row"><button class="btn" id="impConfirm">Importar</button><button class="btn secondary" id="impCancel">Cancelar</button></div>
      </div>`;
      $('#impConfirm').onclick = () => {
        const bm = $('#impMonth').value || guess;
        const r = Store.importTransactions(pendingImport, bm, $('#impCard').value.trim() || 'Cartão');
        pendingImport = null; $('#importPreview').hidden = true; fileInput.value = '';
        month = bm; render();
        toast(`✅ ${r.added} lançamentos importados${r.dup ? ` · ${r.dup} repetidos ignorados` : ''}`);
      };
      $('#impCancel').onclick = () => { pendingImport = null; $('#importPreview').hidden = true; fileInput.value = ''; };
    } catch (err) { toast('⚠️ ' + err.message); }
  }

  $('#txCatFilter').innerHTML += catOptions('').replace(/selected/g, '');
  ['#txSearch', '#txCatFilter', '#txSort'].forEach(s => $(s).addEventListener('input', renderCartao));

  function renderCartao() {
    $('#billMonthLabel').textContent = monthName(month);
    const all = txOf(month);
    $('#billTotal').textContent = fmt(sum(all));
    $('#billCount').textContent = all.length;
    $('#billInst').textContent = fmt(sum(all.filter(t => t.installment)));
    const q = Cats.normalize($('#txSearch').value).trim(), cat = $('#txCatFilter').value;
    let list = all.filter(t => (!q || Cats.normalize(t.description).includes(q)) && (!cat || t.category === cat));
    list.sort($('#txSort').value === 'amount' ? (a, b) => b.amount - a.amount : (a, b) => b.date.localeCompare(a.date));
    const multiCard = new Set(all.map(t => t.card)).size > 1;
    $('#txList').innerHTML = list.length ? list.map(t => `
      <li data-id="${t.id}">
        <div class="li-main">
          <div class="li-title">${esc(t.description)}</div>
          <div class="li-sub">${new Date(t.date + 'T12:00').toLocaleDateString('pt-BR')}${t.installment ? `<span class="pill">${t.installment.cur}/${t.installment.total}</span>` : ''}${multiCard ? `<span class="pill">${esc(t.card)}</span>` : ''}</div>
          <select class="cat-select" aria-label="Categoria">${catOptions(t.category)}</select>
        </div>
        <span class="li-amount ${t.amount < 0 ? 'neg' : ''}">${fmt(t.amount)}</span>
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
    const apply = similar > 0 ? confirm(`Aplicar "${Cats.byId[e.target.value].name}" também aos outros ${similar} lançamento(s) de "${t.description}" e aos próximos que forem importados?`) : true;
    Store.setCategory(id, e.target.value, apply);
    render();
  });
  $('#txList').addEventListener('click', e => {
    if (!e.target.classList.contains('li-del')) return;
    if (confirm('Excluir este lançamento?')) Store.remove('transactions', e.target.closest('li').dataset.id), render();
  });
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
    $('#person1').value = st.people[0]; $('#person2').value = st.people[1]; $('#currency').value = st.currency;
  }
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

  // ---------- render geral ----------
  function render() {
    $('#monthLabel').textContent = monthName(month);
    renderResumo(); renderCartao(); renderRenda(); renderMetas(); renderAjustes();
  }
  render();
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderResumo, 150); });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
