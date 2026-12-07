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

  /** Créditos que abatem a fatura (estorno, reembolso, tax free…): nunca são gastos,
   *  mesmo quando o banco imprime o valor sem sinal de menos. */
  const CREDIT_RE = /estorno|extorno|inclus[aã]o|refund|reembolso|tax\s*-?\s*free|tax refund|devolu[cç][aã]o|cashback|chargeback|contesta[cç][aã]o|abatimento|desconto (concedido|de anuidade)|ajuste a cr[eé]dito|^cr[eé]dito|cr[eé]dito (de|em|ref|por|recebido|concedido)|gutschrift|r[uü]ckerstattung/i;
  const NOT_CREDIT_RE = /^(anuidade|juros|iof|tarifa|encargo|multa)/i; // cobranças que só mencionam "crédito"
  const isCredit = desc => CREDIT_RE.test(desc) && !NOT_CREDIT_RE.test(String(desc).trim());
  const applyCreditSign = r => (isCredit(r.desc) ? { ...r, amount: -Math.abs(r.amount) } : r);

  const PAYMENT_RE = /pagamento (recebido|efetuado|de fatura|fatura|via|pix|em|deb|obrigado|antecipado)|^pagamento\b|pagto|pgto|pag\.? ?fatura|deb(ito|\.)? ?autom|cr[eé]dito de pagamento|inclus[aã]o de pagamento|payment (received|thank)|zahlung erhalten/i;
  // crédito com a palavra "pagamento" no meio também é pagamento da fatura anterior, não estorno
  const isPayment = r => PAYMENT_RE.test(r.desc) || (r.amount < 0 && /pagamento|pagto|pgto|payment|zahlung/i.test(r.desc));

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
    const payments = rows.filter(isPayment);
    rows = rows.filter(r => !isPayment(r) && r.amount !== 0);
    rows = rows.map(r => ({ ...applyCreditSign({ ...r, desc: r.desc.replace(/<(?:style|span|font|strong|b|i|u|em|br|div|p)\b(?:\s+[a-z-]+=(?:'[^']*'|\"[^\"]*\"))*\s*\/?>|<\/(?:style|span|font|strong|b|i|u|em|div|p)\b>?/gi, '').trim() }), installment: installment(r.desc) }));
    return { rows: flagSuspicious(rows), skippedPayments: payments.length };
  }

  // ---------------------------------------------------------------- PDF
  const MONTHS = { jan: 1, fev: 2, feb: 2, mar: 3, mär: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, okt: 10, nov: 11, dez: 12, dec: 12 };
  const DATE_TOKEN = /(^|\s{2,}|\t)(\d{2})[\/.](\d{2})(?:[\/.](\d{2,4}))?(?=\s)|(^|\s{2,}|\t)(\d{1,2})\s?(jan|fev|feb|mar|mär|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|okt|nov|dez|dec)[a-z]*\.?(?=\s)/gi;
  const AMOUNT = /([-−–]\s*)?(?:R\$|€|EUR|BRL)?\s?([-−–]\s*)?(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(\s?[-−–])?(?![\d,])/g;
  const SKIP_RE = /^(total|subtotal|saldo|pagamento|pgto|limite|vencimento|fatura anterior|valor (total|minimo|m[ií]nimo)|encargos financeiros futuros|lan[cç]amentos|resumo|juros (do|de) rotativo previsto|pr[oó]xima fatura)/i;
  const PREV_RE = /saldo anterior|fatura anterior|total da fatura anterior|valor da (última|ultima) fatura/i;
  const TOTAL_RE = /total (desta|da) fatura|total a pagar|valor total (da fatura|desta fatura)?|total de lan[cç]amentos|total da sua fatura/i;

  function amountsIn(s) {
    return [...s.matchAll(AMOUNT)].map(m => ({ index: m.index, text: m[0], value: (m[1] || m[2] || m[3] ? -1 : 1) * Math.abs(parseNumber(m[0].replace(/[-−–]/g, ''))) }));
  }

  const MONTH_NAMES = { janeiro: 1, fevereiro: 2, marco: 3, março: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
  const monthFromName = n => { n = Cats.normalize(n).trim(); return MONTH_NAMES[n] || MONTHS[n.slice(0, 3)] || null; };
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const fullYear = y => (String(y).length === 2 ? 2000 + +y : +y);

  /** Data de vencimento da fatura. Ignora "próximo vencimento" e "fatura anterior".
   *  Se não houver, usa a data de fechamento (+8 dias). Retorna {date, source} ou null. */
  function detectDueDate(full, today) {
    const found = [];
    const scan = (re, src, build) => {
      for (const m of full.matchAll(re)) {
        const before = full.slice(Math.max(0, m.index - 30), m.index);
        if (/pr[oó]xim|anterior|futur/i.test(before + m[0].slice(0, 25))) continue;
        const d = build(m); if (d) found.push({ date: d, source: src });
      }
    };
    const NUM = '(\\d{1,2})[\\/.\\-](\\d{1,2})[\\/.\\-](\\d{2,4})';
    const NAME = '(\\d{1,2})\\s*(?:de\\s+)?([A-Za-zçÇ]{3,9})\\.?\\s*(?:de\\s+)?(\\d{4})';
    const num = m => { const mo = +m[2]; return mo >= 1 && mo <= 12 ? iso(fullYear(m[3]), mo, +m[1]) : null; };
    const name = m => { const mo = monthFromName(m[2]); return mo ? iso(+m[3], mo, +m[1]) : null; };
    scan(new RegExp('venc(?:imento|e)[^\\d]{0,40}' + NUM, 'gi'), 'vencimento', num);
    scan(new RegExp('venc(?:imento|e)[^\\d]{0,40}' + NAME, 'gi'), 'vencimento', name);
    if (!found.length) {
      const add8 = d => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + 8); return t.toISOString().slice(0, 10); };
      scan(new RegExp('fechamento[^\\d]{0,40}' + NUM, 'gi'), 'fechamento', m => { const d = num(m); return d && add8(d); });
      scan(new RegExp('fechamento[^\\d]{0,40}' + NAME, 'gi'), 'fechamento', m => { const d = name(m); return d && add8(d); });
    }
    if (!found.length) return null;
    // a data que mais aparece (o vencimento costuma se repetir no PDF)
    const count = {};
    found.forEach(f => count[f.date] = (count[f.date] || 0) + 1);
    const date = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b))[0];
    return found.find(f => f.date === date);
  }

  /** Primeiro valor logo depois do rótulo (a linha pode ter vários rótulos lado a lado). */
  function amountAfter(line, re) {
    const m = line.match(re);
    if (!m) return null;
    const a = amountsIn(line.slice(m.index + m[0].length));
    return a.length ? Math.abs(a[0].value) : null;
  }

  /** Recebe as linhas de texto do PDF e devolve lançamentos. Exportada para testes. */
  function parsePDFLines(lines, today) {
    const full = lines.join('\n');
    const due = detectDueDate(full, today);
    const billMonth = due ? due.date.slice(0, 7) : null;
    // sem vencimento: usa a data completa mais recente do documento (ex.: emissão) para acertar o ano das compras
    let ref = billMonth;
    if (!ref) {
      const now = today || new Date(), limit = new Date(now.getTime() + 60 * 864e5).toISOString().slice(0, 10);
      const dates = [...full.matchAll(/(\d{2})[\/.](\d{2})[\/.](\d{4})/g)].map(m => `${m[3]}-${m[2]}-${m[1]}`).filter(d => +d.slice(5, 7) <= 12 && d <= limit).sort();
      ref = (dates.pop() || now.toISOString()).slice(0, 7);
    }
    const [ry, rm] = ref.split('-').map(Number);

    let statedTotal = null, previousBalance = null, skippedPayments = 0, paymentsTotal = 0;
    const rows = [];
    for (const raw of lines) {
      const line = raw.replace(/<(?:style|span|font|strong|b|i|u|em|br|div|p)\b(?:\s+[a-z-]+=(?:'[^']*'|\"[^\"]*\"))*\s*\/?>|<\/(?:style|span|font|strong|b|i|u|em|div|p)\b>?/gi, ' ').replace(/[•*·]{2,}\s*\d{4}/g, ' ').replace(/ /g, ' ');
      if (statedTotal == null) { const v = amountAfter(line, TOTAL_RE); if (v != null) statedTotal = v; }
      if (previousBalance == null) { const v = amountAfter(line, PREV_RE); if (v != null) previousBalance = v; }
      const tokens = [...line.matchAll(DATE_TOKEN)];
      tokens.forEach((t, i) => {
        const start = t.index + t[0].length, end = i + 1 < tokens.length ? tokens[i + 1].index : line.length;
        const rest = line.slice(start, end).trim();
        const amts = amountsIn(rest);
        if (!amts.length) return;
        const desc = rest.slice(0, amts[0].index).replace(/\s+/g, ' ').replace(/[-–]\s*$/, '').replace(/\s(USD|EUR|BRL|US\$|GBP)$/i, '').trim();
        if (!/[a-z]{2}/i.test(desc) || SKIP_RE.test(desc)) return;
        let d, mo, y;
        if (t[2]) { d = +t[2]; mo = +t[3]; y = t[4] ? (t[4].length === 2 ? 2000 + +t[4] : +t[4]) : null; }
        else { d = +t[6]; mo = MONTHS[t[7].toLowerCase().slice(0, 3)]; y = null; }
        if (!mo || mo > 12 || d < 1 || d > 31) return;
        if (!y) y = mo > rm ? ry - 1 : ry; // compra de dezembro numa fatura de janeiro = ano anterior
        rows.push({ date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, desc, amount: amts[amts.length - 1].value });
        rows[rows.length - 1] = applyCreditSign(rows[rows.length - 1]);
        if (isPayment(rows[rows.length - 1])) { paymentsTotal += Math.abs(rows.pop().amount); skippedPayments++; }
      });
    }
    // crédito do mesmo valor do saldo anterior = pagamento da fatura passada, seja qual for o nome
    if (previousBalance) rows.forEach(r => { if (r.amount < 0 && Math.abs(Math.abs(r.amount) - previousBalance) < 1) r.likelyPayment = true; });
    flagSuspicious(rows);
    return { rows, billMonth, dueInfo: due, statedTotal, previousBalance, skippedPayments, paymentsTotal };
  }

  /** Crédito enorme (≥ 30% das compras) quase sempre é pagamento da fatura anterior. */
  function flagSuspicious(rows) {
    const gross = rows.filter(r => r.amount > 0).reduce((a, r) => a + r.amount, 0);
    const clearlyRefund = /estorno|extorno|refund|reembolso|tax\s*-?\s*free|devolu[cç][aã]o|cashback|chargeback/i;
    rows.forEach(r => { if (r.amount < 0 && gross && -r.amount >= gross * 0.3 && !clearlyRefund.test(r.desc)) r.likelyPayment = true; });
    return rows;
  }

  let pdfjs = null;
  async function loadPdfjs() {
    if (!pdfjs) {
      pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    }
    return pdfjs;
  }

  /** Extrai as linhas de texto de um PDF (agrupando pedaços pela altura na página). */
  async function pdfToLines(buffer, password) {
    const lib = await loadPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(buffer), password: password || undefined, isEvalSupported: false }).promise;
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const { items } = await page.getTextContent();
      const rowsByY = [];
      for (const it of items) {
        if (!it.str || !it.str.trim()) continue;
        const x = it.transform[4], y = it.transform[5];
        let row = rowsByY.find(r => Math.abs(r.y - y) < 3);
        if (!row) { row = { y, items: [] }; rowsByY.push(row); }
        row.items.push({ x, w: it.width || 0, s: it.str });
      }
      rowsByY.sort((a, b) => b.y - a.y);
      for (const r of rowsByY) {
        r.items.sort((a, b) => a.x - b.x);
        let text = '', prevEnd = null;
        for (const it of r.items) {
          if (prevEnd != null) { const gap = it.x - prevEnd; text += gap > 12 ? '   ' : gap > 1 ? ' ' : ''; }
          text += it.s; prevEnd = it.x + it.w;
        }
        lines.push(text.trim());
      }
    }
    return lines;
  }

  async function parsePDF(buffer, password) {
    const lines = await pdfToLines(buffer, password);
    const { rows, billMonth, dueInfo, statedTotal, skippedPayments, previousBalance, paymentsTotal } = parsePDFLines(lines);
    if (!rows.length) throw new Error('Não consegui ler lançamentos neste PDF. Se for uma imagem escaneada, exportem a fatura em CSV pelo app do banco.');
    return { rows: rows.map(r => ({ ...r, installment: installment(r.desc) })), skippedPayments, billMonth, dueInfo, statedTotal, previousBalance, paymentsTotal };
  }

  window.Importer = { detectDueDate, isCredit, isPayment, parseStatement, parsePDF, parsePDFLines, parseNumber, parseDate, installment };
})();
