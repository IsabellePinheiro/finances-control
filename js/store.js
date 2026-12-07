/* Armazenamento local (localStorage) + backup/compartilhamento em JSON.
 * Estrutura pensada para migrar depois para um backend (Supabase/Firebase)
 * ou para o app iOS sem mudar o formato. */
(function () {
  const KEY = 'financas-a-dois:v1';

  const DEFAULT = () => ({
    version: 1,
    settings: { people: ['Eu', 'Meu noivo'], currency: 'BRL', locale: 'pt-BR', savingsGoalPct: 20, savingsTarget: 0, savingsTargetName: 'Nossa reserva', billLimit: { max: 15000, yellow: 10000, red: 13000 } },
    incomes: [],       // {id, person, description, amount, recurring, month?}
    fixed: [],         // {id, description, amount, category, dueDay, person}
    transactions: [],  // {id, date, description, amount, category, billMonth, card, installment, source}
    budgets: {},       // {categoryId: limiteMensal}
    rules: {},         // {merchantKey: categoryId}
    savings: [],       // {id, month, amount, note}
    updatedAt: null,
  });

  let data;
  try { data = Object.assign(DEFAULT(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); }
  catch { data = DEFAULT(); }
  data.settings = Object.assign(DEFAULT().settings, data.settings);
  Cats.setCustom(data.settings.customCategories);
  Cats.setKeywords(data.settings.extraKeywords);
  // migração: "Compras" foi dividida em Compras online e Varejo & Lojas
  if (!data.migratedVarejo) {
    data.transactions.forEach(t => { if (t.category === 'compras' && !data.rules[Cats.merchantKey(t.description)] && Cats.categorize(t.description) === 'varejo') t.category = 'varejo'; });
    data.migratedVarejo = true;
  }

  // crédito sem categoria própria (ex.: "TAXFREE", "INCLUSAO") vai para Estornos & Créditos
  function creditCategory(desc, amount) {
    const c = Cats.categorize(desc, data.rules);
    return amount < 0 && c === 'outros' ? 'creditos' : c;
  }
  // "Lazer & Viagem" virou duas categorias: move para Viagem o que for viagem (limite antigo continua em Lazer)
  if (!data.migratedViagem) {
    data.transactions.forEach(t => { if (t.category === 'lazer' && !data.rules[Cats.merchantKey(t.description)] && Cats.categorize(t.description) === 'viagem') t.category = 'viagem'; });
    data.migratedViagem = true;
  }
  // v2 da classificação (supermercados, Casamento, Serviços, lojas comuns) + limpeza de marcações que vinham de alguns PDFs
  if (!data.migratedCats2) {
    data.transactions.forEach(t => {
      if (/<[^>]*>?/.test(t.description)) t.description = t.description.replace(/<(?:style|span|font|strong|b|i|u|em|br|div|p)\b(?:\s+[a-z-]+=(?:'[^']*'|\"[^\"]*\"))*\s*\/?>|<\/(?:style|span|font|strong|b|i|u|em|div|p)\b>?/gi, '').replace(/\s{2,}/g, ' ').trim();
      if (t.amount < 0 || data.rules[Cats.merchantKey(t.description)]) return; // escolhas de vocês ficam como estão
      const n = Cats.categorize(t.description);
      if (n === 'outros' || n === t.category) return;
      if (t.category === 'outros' || (t.category === 'varejo' && ['mercado', 'saude', 'casamento'].includes(n)) || (t.category === 'restaurantes' && n === 'mercado')) t.category = n;
    });
    data.migratedCats2 = true;
  }
  // categoria nova "Dev" (o cachorro): reclassifica o que já foi importado, sem mexer no que vocês escolheram à mão
  if (!data.migratedDev) {
    data.transactions.forEach(t => { if (t.category !== 'dev' && !data.rules[Cats.merchantKey(t.description)] && Cats.categorize(t.description) === 'dev') t.category = 'dev'; });
    data.migratedDev = true;
  }
  // correção: créditos que tinham entrado como gasto (valor positivo) passam a abater a fatura
  data.transactions.forEach(t => {
    if (t.amount > 0 && Importer.isCredit(t.description)) { t.amount = -t.amount; if (t.category === 'outros') t.category = 'creditos'; }
  });

  const listeners = [];
  function save() {
    data.updatedAt = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('Falha ao salvar', e); }
    listeners.forEach(fn => fn(data));
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function txHash(t) { return [t.date, Cats.normalize(t.description).trim(), Math.round(t.amount * 100)].join('|'); }

  const Store = {
    get data() { return data; },
    onChange(fn) { listeners.push(fn); },
    save,
    uid,
    add(list, item) { item.id = item.id || uid(); data[list].push(item); save(); return item; },
    update(list, id, patch) { const it = data[list].find(x => x.id === id); if (it) Object.assign(it, patch); save(); },
    remove(list, id) {
      const it = data[list].find(x => x.id === id);
      if (it && it.extId) (data.ofIgnored = data.ofIgnored || []).push(it.extId); // não trazer de novo na próxima sincronização
      data[list] = data[list].filter(x => x.id !== id); save();
    },

    importTransactions(rows, billMonth, card, file) {
      const importId = uid();
      // conta quantas vezes cada lançamento já existe: duas corridas iguais no mesmo dia
      // são legítimas, mas reimportar o mesmo arquivo não deve duplicar nada
      const existing = {};
      data.transactions.forEach(t => { const h = txHash(t); existing[h] = (existing[h] || 0) + 1; });
      const incoming = {};
      let added = 0, dup = 0;
      for (const r of rows) {
        const t = { id: uid(), date: r.date, description: r.desc, amount: Math.round(r.amount * 100) / 100,
          category: creditCategory(r.desc, r.amount), billMonth, card: card || 'Cartão', installment: r.installment, source: 'import', importId, file: file || null, importedAt: new Date().toISOString() };
        const h = txHash(t);
        incoming[h] = (incoming[h] || 0) + 1;
        if (incoming[h] <= (existing[h] || 0)) { dup++; continue; }
        data.transactions.push(t); added++;
      }
      save();
      return { added, dup };
    },

    /** Lançamentos vindos do Open Finance (cada um com extId, o id do banco).
     *  - o que já existe (mesmo extId) é atualizado, mantendo a categoria que vocês escolheram;
     *  - faturas que já foram importadas por arquivo (PDF/CSV/OFX) não são tocadas;
     *  - compra que sumiu da fatura aberta (pendente cancelada) é removida. */
    syncOpenFinance(rows, { card, openMonths = [] } = {}) {
      const byExt = new Map(data.transactions.filter(t => t.extId).map(t => [t.extId, t]));
      const fileMonths = new Set(data.transactions.filter(t => t.source === 'import' && t.card !== 'Cartão de exemplo').map(t => t.billMonth));
      const ignored = new Set(data.ofIgnored || []);
      const fileHashes = new Set(data.transactions.filter(t => !t.extId).map(txHash));
      let added = 0, updated = 0, removed = 0, skipped = 0;
      const skippedMonths = new Set();
      const seen = new Set();
      for (const r of rows) {
        seen.add(r.extId);
        const amount = Math.round(r.amount * 100) / 100;
        const old = byExt.get(r.extId);
        if (old) {
          if (old.amount !== amount || old.billMonth !== r.billMonth || old.date !== r.date || old.description !== r.desc) {
            Object.assign(old, { amount, billMonth: r.billMonth, date: r.date, description: r.desc, installment: r.installment || null });
            updated++;
          }
          old.pending = r.status === 'PENDING';
          continue;
        }
        const t = { id: uid(), extId: r.extId, date: r.date, description: r.desc, amount, category: creditCategory(r.desc, amount),
          billMonth: r.billMonth, card: card || 'Cartão', installment: r.installment || null, source: 'openfinance', pending: r.status === 'PENDING', importedAt: new Date().toISOString() };
        if (ignored.has(r.extId)) continue; // vocês apagaram este lançamento: não volta
        if (fileMonths.has(r.billMonth)) { skipped++; skippedMonths.add(r.billMonth); continue; }
        if (fileHashes.has(txHash(t))) { skipped++; continue; }
        data.transactions.push(t); added++;
      }
      // fatura ainda aberta: o que o banco não manda mais (compra pendente cancelada) sai daqui também
      const open = new Set(openMonths);
      const before = data.transactions.length;
      data.transactions = data.transactions.filter(t => !(t.source === 'openfinance' && open.has(t.billMonth) && !seen.has(t.extId)));
      removed = before - data.transactions.length;
      save();
      return { added, updated, removed, skipped, skippedMonths: [...skippedMonths].sort() };
    },

    /** Muda a categoria de um lançamento e, opcionalmente, cria regra para os parecidos. */
    setCategory(id, category, applyToSimilar) {
      const t = data.transactions.find(x => x.id === id);
      if (!t) return 0;
      t.category = category;
      let n = 1;
      if (applyToSimilar) {
        const key = Cats.merchantKey(t.description);
        if (key) {
          data.rules[key] = category;
          data.transactions.forEach(o => { if (o.id !== id && Cats.merchantKey(o.description) === key) { o.category = category; n++; } });
        }
      }
      save();
      return n;
    },

    exportJSON() { return JSON.stringify(data, null, 2); },
    importJSON(text, mode) {
      const inc = JSON.parse(text);
      if (!inc || !Array.isArray(inc.transactions)) throw new Error('Arquivo de backup inválido.');
      if (mode === 'replace') { data = Object.assign(DEFAULT(), inc); }
      else {
        // mesclar: junta listas sem duplicar ids/lançamentos
        for (const list of ['incomes', 'fixed', 'savings']) {
          const ids = new Set(data[list].map(x => x.id));
          (inc[list] || []).forEach(x => { if (!ids.has(x.id)) data[list].push(x); });
        }
        const seen = new Set(data.transactions.map(txHash));
        inc.transactions.forEach(t => { if (!seen.has(txHash(t))) { data.transactions.push(t); seen.add(txHash(t)); } });
        Object.assign(data.rules, inc.rules || {});
        data.budgets = Object.assign({}, inc.budgets || {}, data.budgets);
        // categorias próprias do outro aparelho (ou de um arquivo de ajustes)
        const mine = data.settings.customCategories = data.settings.customCategories || [];
        ((inc.settings && inc.settings.customCategories) || []).forEach(c => { if (!mine.some(m => m.id === c.id)) mine.push(c); });
        // palavras-chave próprias (arquivo de ajustes pessoais)
        const kw = data.settings.extraKeywords = data.settings.extraKeywords || {};
        Object.entries((inc.settings && inc.settings.extraKeywords) || {}).forEach(([id, list]) => { kw[id] = [...new Set([...(kw[id] || []), ...list])]; });
        // regras novas valem também para o que já foi importado
        data.transactions.forEach(t => { const r = data.rules[Cats.merchantKey(t.description)]; if (r && t.category !== r) t.category = r; });
      }
      Cats.setCustom(data.settings.customCategories);
      Cats.setKeywords(data.settings.extraKeywords);
      save();
    },
    reset() { data = DEFAULT(); Cats.setCustom([]); Cats.setKeywords({}); save(); },
    addCategory(name, emoji) {
      const base = Cats.normalize(name).trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cat';
      let id = 'c-' + base, n = 2; while (Cats.byId[id]) id = 'c-' + base + '-' + n++;
      (data.settings.customCategories = data.settings.customCategories || []).push({ id, name, emoji });
      Cats.setCustom(data.settings.customCategories); save(); return id;
    },
    removeCategory(id) {
      data.settings.customCategories = (data.settings.customCategories || []).filter(c => c.id !== id);
      data.transactions.forEach(t => { if (t.category === id) t.category = 'outros'; });
      data.fixed.forEach(f => { if (f.category === id) f.category = 'outros'; });
      Object.keys(data.rules).forEach(k => { if (data.rules[k] === id) delete data.rules[k]; });
      delete data.budgets[id];
      Cats.setCustom(data.settings.customCategories); save();
    },
  };

  window.Store = Store;
})();
