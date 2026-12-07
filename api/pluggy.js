/* Função da Vercel: busca a fatura do cartão no Open Finance (Meu Pluggy) e devolve
 * os lançamentos já normalizados para o app.
 *
 * Por que existe: o Client Secret da Pluggy não pode ficar no navegador (o repositório
 * é público e qualquer um leria o código). Ele fica só nas variáveis de ambiente da Vercel.
 * Nada é gravado aqui: os dados passam pela função e vão direto para o aparelho.
 *
 * Variáveis de ambiente (Vercel → Settings → Environment Variables):
 *   PLUGGY_CLIENT_ID      Client ID da aplicação no dashboard da Pluggy
 *   PLUGGY_CLIENT_SECRET  Client Secret da mesma aplicação
 *   PLUGGY_ITEM_IDS       id(s) dos itens do Meu Pluggy, separados por vírgula
 *   APP_SYNC_TOKEN        código longo e aleatório que o casal digita no app (protege esta rota)
 */
const crypto = require('crypto');

const API = 'https://api.pluggy.ai';

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function sameToken(given, expected) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

async function pluggy(path, apiKey, fetchImpl) {
  const r = await fetchImpl(API + path, { headers: { 'X-API-KEY': apiKey, Accept: 'application/json' } });
  if (!r.ok) {
    const err = new Error(`Pluggy respondeu ${r.status} em ${path.split('?')[0]}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

/** Lançamento da Pluggy → formato do app (gasto positivo, crédito negativo). */
function normalizeTx(t) {
  const m = t.creditCardMetadata || {};
  // compra internacional: usa o valor convertido em reais quando a Pluggy informa
  const amount = typeof t.amountInAccountCurrency === 'number' ? t.amountInAccountCurrency : t.amount;
  return {
    extId: t.id,
    date: String(t.date || '').slice(0, 10),
    desc: String(t.description || t.descriptionRaw || '').replace(/\s+/g, ' ').trim(),
    amount: Math.round(amount * 100) / 100,
    status: t.status || null,
    billId: m.billId || null,
    installment: m.totalInstallments > 1 && m.installmentNumber ? { cur: m.installmentNumber, total: m.totalInstallments } : null,
    cardNumber: m.cardNumber || null,
  };
}

function normalizeBill(b) {
  return {
    id: b.id,
    dueDate: String(b.dueDate || '').slice(0, 10),
    closingDate: b.billClosingDate ? String(b.billClosingDate).slice(0, 10) : null,
    totalAmount: typeof b.totalAmount === 'number' ? b.totalAmount : null,
  };
}

async function readItem(itemId, apiKey, from, fetchImpl) {
  const item = await pluggy(`/items/${encodeURIComponent(itemId)}`, apiKey, fetchImpl).catch(e => ({ _error: e.message }));
  const info = {
    itemId,
    institution: (item.connector && item.connector.name) || null,
    status: item.status || null,
    error: item._error || (item.executionStatus && /ERROR|EXPIRED/.test(item.executionStatus) ? item.executionStatus : null),
    consentExpiresAt: item.consentExpiresAt || null,
    lastUpdatedAt: item.lastUpdatedAt || null,
    accounts: [],
  };
  const accounts = await pluggy(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey, fetchImpl);
  // resumo de todas as contas (sem valores) para entender o que o banco compartilhou
  info.accountsSeen = (accounts.results || []).map(a => `${a.type || '?'}/${a.subtype || '?'}`);
  for (const acc of accounts.results || []) {
    if (acc.type !== 'CREDIT') continue; // só cartão de crédito
    const bills = await pluggy(`/bills?accountId=${acc.id}&pageSize=100`, apiKey, fetchImpl).catch(() => ({ results: [] }));
    const txs = [];
    let next = `?accountId=${acc.id}&dateFrom=${from}`;
    for (let page = 0; next && page < 20; page++) {
      const r = await pluggy('/v2/transactions' + next, apiKey, fetchImpl);
      txs.push(...(r.results || []));
      next = r.next || null;
    }
    info.accounts.push({
      id: acc.id,
      name: acc.marketingName || acc.name || 'Cartão',
      number: acc.number || null,
      bills: (bills.results || []).map(normalizeBill),
      transactions: txs.map(normalizeTx),
    });
  }
  return info;
}

async function handler(req, res, fetchImpl = globalThis.fetch) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const env = process.env;
  if (!env.APP_SYNC_TOKEN || !env.PLUGGY_CLIENT_ID || !env.PLUGGY_CLIENT_SECRET || !env.PLUGGY_ITEM_IDS) {
    return send(res, 503, { error: 'Open Finance ainda não configurado na Vercel (faltam variáveis de ambiente).' });
  }
  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!sameToken(auth, env.APP_SYNC_TOKEN)) return send(res, 401, { error: 'Código de acesso inválido.' });

  const q = new URL(req.url, 'http://x').searchParams;
  const today = new Date();
  const min = new Date(today.getTime() - 400 * 864e5).toISOString().slice(0, 10);
  let from = /^\d{4}-\d{2}-\d{2}$/.test(q.get('from') || '') ? q.get('from') : new Date(today.getTime() - 120 * 864e5).toISOString().slice(0, 10);
  if (from < min) from = min;

  try {
    const r = await fetchImpl(API + '/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET }),
    });
    if (!r.ok) return send(res, 502, { error: `A Pluggy recusou o Client ID/Secret (${r.status}). Confiram as variáveis na Vercel.` });
    const { apiKey } = await r.json();
    const ids = env.PLUGGY_ITEM_IDS.split(',').map(s => s.trim()).filter(Boolean);
    const items = [];
    for (const id of ids) {
      try { items.push(await readItem(id, apiKey, from, fetchImpl)); }
      catch (e) { items.push({ itemId: id, error: e.message, accounts: [] }); }
    }
    return send(res, 200, { from, fetchedAt: new Date().toISOString(), items });
  } catch (e) {
    return send(res, 502, { error: 'Não consegui falar com a Pluggy: ' + e.message });
  }
}

module.exports = handler;
module.exports.normalizeTx = normalizeTx;
