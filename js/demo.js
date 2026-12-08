/* Dados de exemplo para ver o app funcionando antes de cadastrar os reais. */
(function () {
  function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  function build(currentYM) {
    const rnd = seeded(42);
    const [cy, cm] = currentYM.split('-').map(Number);
    const months = [];
    for (let k = 11; k >= 0; k--) { const d = new Date(cy, cm - 1 - k, 1); months.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
    const first = months[0];
    const people = Store.data.settings.people;
    const incomes = [
      { id: Store.uid(), person: people[0], description: 'Salário', amount: 6500, recurring: true, since: first },
      { id: Store.uid(), person: people[1], description: 'Salário', amount: 7200, recurring: true, since: first },
      { id: Store.uid(), person: people[1], description: 'Freela', amount: 1200, recurring: false, month: months[4] },
    ];
    const fixed = [
      ['Aluguel', 2800, 'contas', 5], ['Condomínio', 650, 'contas', 10], ['Energia', 220, 'contas', 15],
      ['Internet + celulares', 210, 'contas', 20], ['Academia (2 pessoas)', 240, 'saude', 8],
    ].map(([description, amount, category, dueDay]) => ({ id: Store.uid(), description, amount, category, dueDay, since: first }));

    const merchants = [
      ['IFOOD *RESTAURANTE', 40, 140, 9], ['UBER *TRIP', 15, 55, 8], ['SUPERMERCADO PAO DE ACUCAR', 120, 480, 5],
      ['CARREFOUR', 90, 350, 3], ['NETFLIX.COM', 55.9, 55.9, 1], ['SPOTIFY', 34.9, 34.9, 1], ['AMAZON MARKETPLACE', 60, 400, 3],
      ['DROGASIL', 30, 160, 2], ['RESTAURANTE OUTBACK', 180, 320, 1], ['POSTO SHELL', 150, 260, 2], ['STARBUCKS', 18, 45, 4],
      ['SHOPEE', 40, 180, 2], ['CINEMARK INGRESSO', 60, 90, 1], ['RENNER LOJA SHOPPING', 90, 380, 2], ['ZARA BRASIL', 150, 450, 1], ['RESTAURANTE MADERO', 120, 260, 2],
    ];
    const tx = [];
    months.forEach((bm, mi) => {
      const [y, m] = bm.split('-').map(Number);
      merchants.forEach(([name, lo, hi, n]) => {
        const growth = /IFOOD|OUTBACK|MADERO/.test(name) ? 0.7 + mi * 0.06 : 1; // delivery e restaurante crescendo
        const times = Math.max(1, Math.round(n * growth * (0.7 + rnd() * 0.7)));
        for (let i = 0; i < times; i++) {
          const day = 1 + Math.floor(rnd() * 27);
          const d = new Date(y, m - 2, day);
          tx.push({ date: d.toISOString().slice(0, 10), desc: name, amount: Math.round((lo + rnd() * (hi - lo)) * 100) / 100, bm });
        }
      });
      // compras parceladas
      const parc = [['MAGALU GELADEIRA', 4200, 10, 0], ['LATAM AIRLINES', 3100, 6, 2], ['IKEA SOFA', 2400, 8, 3], ['AMAZON NOTEBOOK', 5400, 10, 5],
        ['AIRBNB LISBOA', 2600, 6, 7], ['ZARA BRASIL', 900, 3, 8], ['APPLE.COM IPHONE', 7200, 12, 9], ['RENNER LOJA', 600, 3, 10], ['DECOLAR PACOTE', 4800, 8, 11]];
      parc.forEach(([name, total, n, startIdx]) => {
        const cur = mi - startIdx + 1;
        if (cur >= 1 && cur <= n) tx.push({ date: `${y}-${String(m).padStart(2, '0')}-02`, desc: `${name} ${String(cur).padStart(2, '0')}/${String(n).padStart(2, '0')}`, amount: Math.round(total / n * 100) / 100, bm });
      });
    });
    const savings = months.slice(0, 11).map((mo, i) => ({ id: Store.uid(), month: mo, amount: [1500, 800, 400, 1200, 300, 600, 0, 200, 900, 0, 300][i], note: 'Poupança' })).filter(x => x.amount);
    return { incomes, fixed, tx, savings };
  }

  window.Demo = {
    load(currentYM) {
      const d = build(currentYM);
      const data = Store.data;
      data.incomes.push(...d.incomes);
      data.fixed.push(...d.fixed);
      data.savings.push(...d.savings);
      data.settings.savingsTarget = data.settings.savingsTarget || 30000;
      data.settings.savingsTargetName = data.settings.savingsTargetName || 'Reserva de emergência';
      data.budgets = Object.assign({ restaurantes: 900, mercado: 1600, compras: 600, transporte: 500 }, data.budgets);
      const byMonth = {};
      d.tx.forEach(t => (byMonth[t.bm] = byMonth[t.bm] || []).push({ ...t, installment: Importer.installment(t.desc) }));
      Object.entries(byMonth).forEach(([bm, rows]) => Store.importTransactions(rows, bm, 'Cartão de exemplo'));
    },
  };
})();
