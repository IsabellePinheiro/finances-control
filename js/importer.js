/* Leitura de extratos/faturas do cartão: CSV (Nubank, Inter, Itaú, C6, bancos
 * europeus…) e OFX. Tudo roda no navegador — o arquivo nunca sai do aparelho. */
(function () {
  function parseNumber(raw) {
    let s = String(raw ?? '').trim().replace(/\s/g, '').replace(/[R$€$]/g, '').replace(/EUR|BRL/gi, '');
    if (!s) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
    const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
    else s = s.replace(/,/g, '');                                         // 1,234.56
    const n = parseFloat(s);
    return neg ? -n : n;
  }

  function parseDate(raw) {
    const s = String(raw ?? '').trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) {
      const y = m[3].length === 2 ? '20' + m[3] : m[3];
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX 20261204
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  function splitCSVLine(line, delim) {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === delim && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(c => c.trim());
  }

  const HEADS = {
    date: ['date', 'data', 'datum', 'data da compra', 'data de compra', 'buchungsdatum', 'transaction date'],
    desc: ['title', 'titulo', 'descricao', 'description', 'estabelecimento', 'historico', 'lancamento', 'beschreibung', 'merchant', 'buchungstext', 'verwendungszweck'],
    amount: ['amount', 'valor', 'valor (r$)', 'valor em r$', 'betrag', 'quantia', 'value'],
  };

  function findCol(headers, names) {
    const h = headers.map(x => Cats.normalize(x).trim());
    for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; }
    for (const n of names) { const i = h.findIndex(x => x.startsWith(n)); if (i >= 0) return i; }
    return -1;
  }

  function parseCSV(text) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) throw new Error('Arquivo vazio.');
    // acha a linha de cabeçalho (alguns bancos colocam linhas de título antes)
    let headerIdx = 0, delim = ',', cols = null;
    for (let i = 0; i < Math.min(lines.length, 15); i++) {
      for (const d of [';', ',', '\t']) {
        const cells = splitCSVLine(lines[i], d);
        if (cells.length < 3) continue;
        const c = { date: findCol(cells, HEADS.date), desc: findCol(cells, HEADS.desc), amount: findCol(cells, HEADS.amount) };
        if (c.date >= 0 && c.desc >= 0 && c.amount >= 0) { headerIdx = i; delim = d; cols = c; break; }
      }
      if (cols) break;
    }
    if (!cols) throw new Error('Não encontrei as colunas de data, descrição e valor. Exporte a fatura em CSV pelo app do banco.');
    const rows = [];
    for (const line of lines.slice(headerIdx + 1)) {
      const cells = splitCSVLine(line, delim);
      const date = parseDate(cells[cols.date]);
      const amount = parseNumber(cells[cols.amount]);
      const desc = (cells[cols.desc] || '').trim();
      if (date && !isNaN(amount) && desc) rows.push({ date, desc, amount });
    }
    return rows;
  }

  function parseOFX(text) {
    const rows = [];
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    for (const b of blocks) {
      const tag = t => { const m = b.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
      const date = parseDate(tag('DTPOSTED'));
      // no OFX de cartão compras vêm negativas: invertemos para "gasto = positivo"
      const amount = -parseNumber(tag('TRNAMT'));
      const desc = tag('MEMO') || tag('NAME');
      if (date && !isNaN(amount) && desc) rows.push({ date, desc, amount });
    }
    return rows;
  }

  const PAYMENT_RE = /pagamento (recebido|efetuado|de fatura|fatura)|pagto|payment received|zahlung erhalten|credito de pagamento/i;

  function installment(desc) {
    const m = Cats.normalize(desc).match(/(?:parcela\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})(?!\d)/);
    if (!m) return null;
    const cur = +m[1], total = +m[2];
    if (total < 2 || cur < 1 || cur > total || total > 48) return null;
    return { cur, total };
  }

  /** Retorna lançamentos normalizados: gasto positivo, estorno negativo, pagamentos removidos. */
  function parseStatement(text, filename) {
    const isOFX = /\.ofx$/i.test(filename || '') || /<OFX>/i.test(text);
    let rows = isOFX ? parseOFX(text) : parseCSV(text);
    if (!isOFX) {
      // alguns bancos exportam compras como negativas — se a maioria for negativa, inverte
      const neg = rows.filter(r => r.amount < 0).length;
      if (neg > rows.length / 2) rows = rows.map(r => ({ ...r, amount: -r.amount }));
    }
    const payments = rows.filter(r => PAYMENT_RE.test(r.desc));
    rows = rows.filter(r => !PAYMENT_RE.test(r.desc) && r.amount !== 0);
    rows = rows.map(r => ({ ...r, installment: installment(r.desc) }));
    return { rows, skippedPayments: payments.length };
  }

  window.Importer = { parseStatement, parseNumber, parseDate, installment };
})();
