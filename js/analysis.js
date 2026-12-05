/* Análise dos hábitos de consumo e projeção da fatura.
 * Tudo é estatística simples sobre os lançamentos (médias, tendência, recorrência),
 * calculada no próprio aparelho — nenhum dado sai daqui. */
(function () {
  const ymOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + k, 1)); };
  const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (+f(x) || 0), 0);
  const avg = arr => (arr.length ? sum(arr) / arr.length : 0);
  const round = v => Math.round(v * 100) / 100;

  // categorias onde dá para cortar no curto prazo (contas, saúde e Dev ficam de fora do plano)
  const DISCRETIONARY = ['restaurantes', 'compras', 'varejo', 'lazer', 'viagem', 'transporte', 'mercado', 'outros', 'casa', 'educacao'];

  /** Inclinação da reta (mínimos quadrados) — quanto a fatura sobe/desce por mês. */
  function slope(values) {
    const n = values.length; if (n < 2) return 0;
    const xm = (n - 1) / 2, ym = avg(values);
    let num = 0, den = 0;
    values.forEach((v, i) => { num += (i - xm) * (v - ym); den += (i - xm) ** 2; });
    return den ? num / den : 0;
  }

  const median = arr => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y), h = Math.floor(a.length / 2); return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; };

  function analyze(data, endMonth, nMonths, todayYM, inner) {
    // viagem fora do teto: a fatura, a projeção e o plano olham só o dia a dia; o mapa de calor mostra tudo
    const travelOut = !!(data.settings.billLimit || {}).excludeTravel;
    const allTx = data.transactions;
    const tx = travelOut ? allTx.filter(t => t.category !== 'viagem') : allTx;
    const months = Array.from({ length: nMonths }, (_, i) => addMonths(endMonth, i - nMonths + 1));
    const byMonth = {}, byMonthAll = {}; months.forEach(m => { byMonth[m] = []; byMonthAll[m] = []; });
    tx.forEach(t => { if (byMonth[t.billMonth]) byMonth[t.billMonth].push(t); });
    allTx.forEach(t => { if (byMonthAll[t.billMonth]) byMonthAll[t.billMonth].push(t); });
    const dataMonths = months.filter(m => byMonthAll[m].length);
    const L = data.settings.billLimit || {};
    const budgets = data.budgets || {};

    const bill = m => sum(byMonth[m], t => t.amount);
    const instPart = m => sum(byMonth[m].filter(t => t.installment), t => t.amount);
    const newPlans = m => byMonth[m].filter(t => t.installment && t.installment.cur === 1 && t.amount > 0);

    const bills = dataMonths.map(bill);
    const result = {
      months, dataMonths,
      bills: months.map(m => (byMonth[m].length ? round(bill(m)) : 0)),
      avgBill: avg(bills), maxBill: Math.max(0, ...bills), minBill: bills.length ? Math.min(...bills) : 0,
      maxMonth: dataMonths[bills.indexOf(Math.max(...bills))],
      slope: slope(bills),
      monthsOver: { yellow: bills.filter(b => L.yellow && b >= L.yellow).length, red: bills.filter(b => L.red && b >= L.red).length, max: bills.filter(b => L.max && b > L.max).length },
      instShare: sum(dataMonths.map(instPart)) / (sum(bills) || 1),
      travelOut, travel: months.map(m => round(sum(byMonthAll[m].filter(t => t.category === 'viagem'), t => t.amount))),
    };

    // ---- matriz categoria × mês
    const cats = {};
    dataMonths.forEach(m => byMonthAll[m].forEach(t => {
      const c = t.category || 'outros';
      const row = cats[c] = cats[c] || { id: c, values: {}, variable: {}, count: {} };
      row.values[m] = (row.values[m] || 0) + t.amount;
      row.count[m] = (row.count[m] || 0) + 1;
      if (!t.installment) row.variable[m] = (row.variable[m] || 0) + t.amount;
    }));
    const half = Math.max(1, Math.floor(dataMonths.length / 2));
    const recentMs = dataMonths.slice(-Math.min(3, half)), olderMs = dataMonths.slice(0, dataMonths.length - recentMs.length).slice(-recentMs.length * 2);
    result.categories = Object.values(cats).map(r => {
      const vals = dataMonths.map(m => r.values[m] || 0);
      const recent = avg(recentMs.map(m => r.values[m] || 0)), older = avg(olderMs.map(m => r.values[m] || 0));
      const budget = +budgets[r.id] || 0;
      return {
        id: r.id, values: r.values, total: sum(vals), avg: avg(vals), recent, older,
        change: older > 0 ? recent / older - 1 : null,
        overBudget: budget ? dataMonths.filter(m => (r.values[m] || 0) > budget).length : 0, budget,
        variableRecent: avg(dataMonths.slice(-3).map(m => r.variable[m] || 0)),
        variableBest: dataMonths.length ? Math.min(...dataMonths.slice(-6).map(m => r.variable[m] || 0)) : 0,
        countAvg: avg(dataMonths.map(m => r.count[m] || 0)),
        instRecent: avg(dataMonths.slice(-3).map(m => (r.values[m] || 0) - (r.variable[m] || 0))),
        variableMedian: median(dataMonths.map(m => r.variable[m] || 0)),
      };
    }).filter(c => c.total > 0 && c.id !== 'creditos').sort((a, b) => b.total - a.total);
    result.catVariable = Object.fromEntries(Object.values(cats).map(r => [r.id, dataMonths.map(m => r.variable[m] || 0)]));

    // ---- estabelecimentos recorrentes (assinaturas) e "gotas" (muitos gastos pequenos)
    const merch = {};
    dataMonths.forEach(m => byMonth[m].forEach(t => {
      if (t.amount <= 0 || t.installment) return;
      const k = Cats.merchantKey(t.description); if (!k) return;
      const g = merch[k] = merch[k] || { key: k, name: t.description.replace(/\s{2,}/g, ' '), category: t.category, months: {}, amounts: [] };
      g.months[m] = (g.months[m] || 0) + 1; g.amounts.push(t.amount);
    }));
    const lastData = dataMonths.slice(-4);
    result.recurring = Object.values(merch).filter(g => {
      const seen = lastData.filter(m => g.months[m]).length;
      const perMonth = g.amounts.length / Object.keys(g.months).length;
      const mx = Math.max(...g.amounts), mn = Math.min(...g.amounts);
      return lastData.length >= 3 && seen >= 3 && perMonth <= 1.5 && mn > 0 && mx / mn <= 1.35 && avg(g.amounts) <= 600;
    }).map(g => ({ name: g.name, category: g.category, monthly: avg(g.amounts), yearly: avg(g.amounts) * 12, monthsSeen: Object.keys(g.months).length }))
      .sort((a, b) => b.monthly - a.monthly);
    result.frequent = Object.values(merch).map(g => ({ name: g.name, category: g.category, perMonth: g.amounts.length / (dataMonths.length || 1), ticket: avg(g.amounts), monthly: sum(g.amounts) / (dataMonths.length || 1) }))
      .filter(g => g.perMonth >= 4 && g.ticket < 150).sort((a, b) => b.monthly - a.monthly);

    // ---- parcelamentos: compromisso novo assumido por mês
    const plansRecent = dataMonths.slice(-3).map(newPlans);
    result.newInst = {
      perMonthCount: avg(plansRecent.map(p => p.length)),
      perMonthValue: avg(plansRecent.map(p => sum(p, t => t.amount))),
      avgDuration: avg(plansRecent.flat().map(t => t.installment.total)) || 0,
      totalCommitted: sum(plansRecent.flat(), t => t.amount * t.installment.total) / (plansRecent.length || 1),
    };

    // ---- IOF / compras no exterior
    result.iof = sum(dataMonths.flatMap(m => byMonth[m]).filter(t => /\biof\b/i.test(t.description)), t => t.amount);

    // ---- picos: meses bem acima da média e o que puxou
    result.peaks = dataMonths.filter(m => bill(m) > result.avgBill * 1.2 && bill(m) - result.avgBill > 500).map(m => {
      const driver = result.categories.map(c => ({ c, d: (c.values[m] || 0) - c.avg })).sort((a, b) => b.d - a.d)[0];
      return { month: m, value: bill(m), driver: driver && driver.c.id, driverDelta: driver ? driver.d : 0 };
    });

    // ---- projeção dos próximos meses (a partir da fatura mais recente com dados)
    const base = dataMonths[dataMonths.length - 1];
    // nível "normal" do dia a dia: mediana dos últimos 12 meses. Se os meses recentes foram atípicos
    // (ex.: morando fora), a projeção usa o maior dos dois, para não prometer uma fatura baixa demais.
    result.variableMedian = median(dataMonths.map(m => bill(m) - instPart(m)));
    const b12 = !inner && nMonths < 12 ? analyze(data, endMonth, 12, todayYM, true) : result;
    const recent3 = avg(dataMonths.slice(-3).map(m => bill(m) - instPart(m)));
    const variableBase = Math.max(recent3, b12.variableMedian);
    result.baseFromMedian = b12.variableMedian > recent3;
    const r12Values = id => { const src = b12.catVariable || result.catVariable; return (src && src[id]) || []; };
    const catMedian = id => ((b12.categories || result.categories).find(c => c.id === id) || {}).variableMedian || 0;
    const latestByCard = {};
    tx.forEach(t => { if (t.billMonth <= endMonth && (!latestByCard[t.card] || t.billMonth > latestByCard[t.card])) latestByCard[t.card] = t.billMonth; });
    // a projeção começa no mês atual se a última fatura importada for antiga
    const gap = base && todayYM ? (+todayYM.slice(0, 4) - +base.slice(0, 4)) * 12 + (+todayYM.slice(5) - +base.slice(5)) : 1;
    const offset = Math.max(1, gap);
    result.projection = Array.from({ length: 6 }, (_, i) => {
      const k = offset + i, m = base ? addMonths(base, k) : addMonths(endMonth, k);
      const committed = sum(tx.filter(t => t.installment && t.billMonth === latestByCard[t.card] && t.installment.total - t.installment.cur >= k), t => t.amount);
      const snowball = result.newInst.perMonthValue * Math.min(k, Math.max(1, Math.round(result.newInst.avgDuration)));
      return { month: m, committed: round(committed), variable: round(variableBase), snowball: round(snowball), total: round(committed + variableBase + snowball) };
    });
    result.variableBase = variableBase;

    // ---- sugestões de corte: voltar ao "melhor mês" recente de cada categoria flexível
    result.levers = result.categories.filter(c => DISCRETIONARY.includes(c.id) && (!travelOut || c.id !== 'viagem')).map(c => ({ c, ref: Math.max(c.variableRecent, catMedian(c.id)) })).filter(x => x.ref > 100).map(({ c, ref }) => {
      // "melhor mês" ignora meses atípicos (menos da metade do normal, ex.: morando fora) e o corte sugerido vai até 30%
      const typical = r12Values(c.id).filter(v => v >= ref * 0.5);
      const best = typical.length ? Math.min(...typical) : ref;
      const target = Math.max(best, ref * 0.7);
      const save = Math.max(0, ref - target);
      const pct = ref ? Math.min(50, Math.round(save / ref * 100 / 5) * 5) : 0;
      return { id: c.id, recent: ref, best, inst: c.instRecent, suggestedPct: pct };
    }).sort((a, b) => b.recent - a.recent).slice(0, 6);

    result.insights = buildInsights(result, L);
    return result;
  }

  /** Transforma os números em frases, ordenadas pelo impacto em R$/mês. */
  function buildInsights(r, L) {
    const out = [];
    const name = id => (Cats.byId[id] ? `${Cats.byId[id].emoji} ${Cats.byId[id].name}` : id);
    const n = r.dataMonths.length;
    if (r.newInst.perMonthCount >= 1 && r.newInst.perMonthValue > 100) out.push({
      sev: 'critical', icon: '❄️', kind: 'parcelas', impact: r.newInst.perMonthValue,
      title: 'Bola de neve dos parcelamentos',
      text: `Nos últimos meses vocês começaram em média <b>${r.newInst.perMonthCount < 1.5 ? '1 compra parcelada' : Math.round(r.newInst.perMonthCount) + ' compras parceladas'} por mês</b>, cada leva somando <b>{m:${r.newInst.perMonthValue}}</b> a mais por mês por ~${Math.round(r.newInst.avgDuration)} meses. Hoje <b>${Math.round(r.instShare * 100)}%</b> da fatura já são parcelas.`,
      action: 'Pausar novos parcelamentos é o corte mais forte: o efeito acumula mês a mês.',
    });
    const overs = r.categories.filter(c => c.budget && c.overBudget >= Math.max(2, Math.ceil(n / 2)));
    if (overs.length) {
      const unreal = overs.filter(c => c.avg > c.budget * 1.3);
      out.push({
        sev: 'critical', icon: '🔁', kind: 'limite', impact: sum(overs, c => Math.max(0, c.avg - c.budget)),
        title: overs.length === 1 ? `${name(overs[0].id)} estoura o limite quase todo mês` : `${overs.length} categorias estouram o limite quase todo mês`,
        text: overs.map(c => `${name(c.id)}: <b>${c.overBudget} de ${n} meses</b> acima de {m:${c.budget}} (média {m:${c.avg}})`).join('<br>'),
        action: unreal.length ? 'Limite muito abaixo da média vira só alarme: usem o plano abaixo para definir limites intermediários e reduzir aos poucos.' : 'Estão perto: acompanhem essas categorias na segunda quinzena.',
      });
    }
    r.categories.filter(c => c.change != null && c.change >= 0.2 && c.recent - c.older >= 150).forEach(c => out.push({
      sev: 'warning', icon: '📈', kind: 'alta', impact: c.recent - c.older,
      title: `${name(c.id)} está subindo`,
      text: `Média recente de {m:${c.recent}}/mês contra {m:${c.older}} antes (<b>+${Math.round(c.change * 100)}%</b>).` + (c.instRecent > c.recent * 0.5 ? ' A maior parte são <b>parcelas</b> de compras recentes, ou seja, já está contratado.' : ''),
      action: c.id === 'viagem' ? 'Viagem cabe melhor numa reserva separada, guardada antes, do que na fatura depois.' : c.instRecent > c.recent * 0.5 ? 'Não dá para cortar o que já foi parcelado; evitem novas compras parceladas nessa categoria.' : 'Vale entender o que mudou (rotina, mudança de hábito, evento pontual).',
    }));
    r.frequent.slice(0, 2).forEach(f => out.push({
      sev: 'warning', icon: '💧', kind: 'gotas', impact: f.monthly * 0.4,
      title: `Gotinhas: ${f.name}`,
      text: `<b>${Math.round(f.perMonth)} vezes por mês</b>, ticket médio de {m:${f.ticket}}: dá <b>{m:${f.monthly}}/mês</b> ({m:${f.monthly * 12}} por ano).`,
      action: 'Gastos pequenos e frequentes passam despercebidos. Combinem um número de vezes por semana.',
    }));
    if (r.recurring.length) {
      const tot = sum(r.recurring, x => x.monthly);
      out.push({
        sev: 'info', icon: '🔄', kind: 'assinaturas', impact: tot * 0.3,
        title: `${r.recurring.length} cobranças que se repetem todo mês`,
        text: `Somam <b>{m:${tot}}/mês</b>, ou <b>{m:${tot * 12}} por ano</b>. Vejam a lista em “Assinaturas e recorrentes”.`,
        action: 'Cancelar as que ninguém usa é um corte sem esforço.',
      });
    }
    r.peaks.forEach(p => out.push({
      sev: 'info', icon: '⛰️', kind: 'pico', impact: 0,
      title: `Pico em {mes:${p.month}}`,
      text: `Fatura de {m:${p.value}}, puxada principalmente por ${name(p.driver)} (+{m:${p.driverDelta}} acima do normal).`,
      action: 'Gastos grandes previsíveis (viagem, presentes, festas) cabem melhor se forem guardados antes, em vez de parcelados.',
    }));
    if (r.iof > 50) out.push({
      sev: 'info', icon: '🌍', kind: 'iof', impact: 0,
      title: 'IOF de compras no exterior',
      text: `{m:${r.iof}} pagos só de IOF no período.`,
      action: 'Para compras em euro, um cartão de débito/conta global costuma sair mais barato.',
    });
    r.categories.filter(c => c.change != null && c.change <= -0.2 && c.older - c.recent >= 150).forEach(c => out.push({
      sev: 'good', icon: '✅', kind: 'queda', impact: 0,
      title: `${name(c.id)} caiu`,
      text: `De {m:${c.older}} para {m:${c.recent}} por mês (<b>${Math.round(c.change * 100)}%</b>).`,
      action: 'Mantenham assim!',
    }));
    const order = { critical: 0, warning: 1, info: 2, good: 3 };
    return out.sort((a, b) => order[a.sev] - order[b.sev] || b.impact - a.impact);
  }

  /** Aplica o plano (cortes % por categoria, pausar parcelamentos) sobre a projeção. */
  function simulate(result, plan) {
    const cut = sum(result.levers, l => l.recent * (plan.cuts[l.id] || 0) / 100) + (plan.subscriptions || 0);
    return result.projection.map(p => {
      const snow = plan.pauseInst ? 0 : p.snowball;
      return { ...p, planned: round(Math.max(0, p.committed + Math.max(0, p.variable - cut) + snow)), cut };
    });
  }

  window.Analysis = { analyze, simulate, DISCRETIONARY };
})();
