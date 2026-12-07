/* Fatura automática via Open Finance (Meu Pluggy).
 * O app chama a função /api/pluggy (na Vercel), que guarda as chaves da Pluggy.
 * O código de acesso fica só neste aparelho (não vai no backup nem no GitHub). */
(function () {
  const KEY = 'financas-a-dois:openfinance';
  const ymOf = d => d.slice(0, 7);
  const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const minusDays = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const todayISO = () => new Date().toISOString().slice(0, 10);

  let cfg;
  try { cfg = JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { cfg = {}; }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* sem espaço */ } };

  /** Mês da fatura (mês do vencimento) de um lançamento. */
  function billMonthFor(tx, bills) {
    const sorted = [...bills].filter(b => b.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (tx.billId) { const b = sorted.find(x => x.id === tx.billId); if (b) return ymOf(b.dueDate); }
    if (!sorted.length) return addMonths(ymOf(tx.date), 1); // sem faturas: compra cai na fatura do mês seguinte
    const closing = b => b.closingDate || minusDays(b.dueDate, 7);
    const b = sorted.find(x => closing(x) >= tx.date);
    return b ? ymOf(b.dueDate) : addMonths(ymOf(sorted[sorted.length - 1].dueDate), 1); // fatura aberta
  }

  /** Resposta da função → lançamentos prontos para o Store. Exportada para testes. */
  function prepare(payload, { startMonth, today = todayISO() } = {}) {
    const rows = [], bills = {}, openMonths = new Set(), problems = [];
    let payments = 0;
    const diag = { accounts: [], cards: 0, received: 0, before: 0, future: 0, billMonths: [], lastDate: null, itemStatus: [] };
    for (const item of payload.items || []) {
      if (item.error) problems.push(`${item.institution || 'Banco'}: ${item.error}`);
      diag.accounts.push(...(item.accountsSeen || []));
      diag.itemStatus.push([item.status, item.lastUpdatedAt && item.lastUpdatedAt.slice(0, 10)].filter(Boolean).join(' '));
      for (const acc of item.accounts || []) {
        diag.cards++;
        acc.bills.forEach(b => diag.billMonths.push(ymOf(b.dueDate)));
        const closed = new Set(acc.bills.filter(b => (b.closingDate || minusDays(b.dueDate, 7)) < today).map(b => ymOf(b.dueDate)));
        acc.bills.forEach(b => { const m = ymOf(b.dueDate); if (b.totalAmount != null) bills[m] = (bills[m] || 0) + b.totalAmount; });
        for (const t of acc.transactions) {
          diag.received++;
          if (t.date && (!diag.lastDate || t.date > diag.lastDate)) diag.lastDate = t.date;
          if (t.date > today) { diag.future++; continue; }
          if (!t.date || !t.desc || !t.amount) continue;
          if (t.amount < 0 && Importer.isPayment({ desc: t.desc, amount: t.amount })) { payments++; continue; }
          const billMonth = billMonthFor(t, acc.bills);
          if (startMonth && billMonth < startMonth) { diag.before++; continue; }
          if (!closed.has(billMonth)) openMonths.add(billMonth);
          rows.push({ ...t, billMonth });
        }
      }
    }
    diag.billMonths = [...new Set(diag.billMonths)].sort();
    return { rows, bills, openMonths: [...openMonths], payments, problems, diag };
  }

  function defaultCard() {
    const count = {};
    Store.data.transactions.forEach(t => { if (t.card && t.card !== 'Cartão de exemplo') count[t.card] = (count[t.card] || 0) + 1; });
    return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 'Cartão principal';
  }
  function defaultStartMonth() {
    // a partir da fatura seguinte à última importada por arquivo (as antigas ficam como estão)
    const months = Store.data.transactions.filter(t => t.source === 'import' && t.card !== 'Cartão de exemplo').map(t => t.billMonth).sort();
    const now = new Date(), cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    return months.length ? addMonths(months[months.length - 1], 1) : cur;
  }

  let running = null;
  async function sync() {
    if (running) return running;
    running = (async () => {
      if (!cfg.token) throw new Error('Informem o código de acesso em Ajustes.');
      const startMonth = cfg.startMonth || defaultStartMonth();
      const from = addMonths(startMonth, -12) + '-01'; // compras parceladas antigas ainda caem nas faturas novas
      let r;
      try { r = await fetch(`api/pluggy?from=${from}`, { headers: { Authorization: 'Bearer ' + cfg.token }, cache: 'no-store' }); }
      catch { throw new Error('Sem internet ou o site não respondeu.'); }
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Erro ${r.status}`);
      const p = prepare(body, { startMonth });
      const res = Store.syncOpenFinance(p.rows, { card: cfg.card || defaultCard(), openMonths: p.openMonths });
      const consent = (body.items || []).map(i => i.consentExpiresAt).filter(Boolean).sort()[0] || null;
      cfg.last = { at: new Date().toISOString(), ...res, payments: p.payments, problems: p.problems, consentExpiresAt: consent, diag: p.diag, startMonth,
        institutions: [...new Set((body.items || []).map(i => i.institution).filter(Boolean))] };
      cfg.bills = p.bills;
      persist();
      return cfg.last;
    })();
    try { return await running; } finally { running = null; }
  }

  window.OpenFinance = {
    get config() { return cfg; },
    configure(patch) { Object.assign(cfg, patch); persist(); },
    forget() { cfg = {}; persist(); },
    enabled: () => !!cfg.token,
    defaultCard, defaultStartMonth, sync, prepare, billMonthFor,
    /** Total que o banco informa para a fatura do mês (para conferência), ou null. */
    bankTotal: ym => (cfg.bills && cfg.bills[ym] != null ? cfg.bills[ym] : null),
    /** Sincroniza ao abrir o app se a última vez foi há mais de 6 horas. */
    due: () => !!cfg.token && (!cfg.last || Date.now() - new Date(cfg.last.at).getTime() > 6 * 3600e3),
  };
})();
