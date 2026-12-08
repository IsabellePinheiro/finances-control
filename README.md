# Finances Control

A visual dashboard to keep track of **income, fixed expenses and the credit card bill**, on your own or as a couple.

It runs in the browser on phone and desktop, can be **installed on the iPhone home screen** (PWA) and is structured to become a native iOS app later.

> The app's interface is in Brazilian Portuguese and amounts default to BRL (R$). Euro and US dollar are also supported.

## Features

| Tab | What it does |
|---|---|
| 📊 **Resumo** (Summary) | **Bill ceiling** meter (green → yellow → red, with 6-month history), what's left this month, alerts, where the income goes, **top spending categories** (ranking with % and change vs. average; tap to see merchants, history and largest purchases), last 6 months comparison and **installments already committed**. |
| 💳 **Cartão** (Card) | Imports the bill as **PDF**, CSV or OFX, categorizes everything automatically, lets you fix a category (and learns it for next time), search, filter and add manual or installment purchases. |
| 🧠 **Análise** (Analysis) | **3, 6 or 12-month** history: bill per month with the alert bands, **category heat map** (where the budget overflows every month), automatically detected patterns (installment snowball, categories over their limit or trending up, frequent small spends like delivery and ride-hailing, subscriptions, spikes, foreign transaction tax) and a **plan for the coming months**: bill projection (contracted installments + average one-off spending + pace of new installments) and a cut simulator that can become category limits. |
| 💰 **Renda & Fixas** (Income & Fixed costs) | Each person's income (recurring or one-off) and fixed costs paid outside the card (rent, condo fees, utilities…). |
| 🎯 **Metas** (Goals) | Bill ceiling with alert bands (yellow and red), % of income to save, savings goal with progress bar and forecast, log of what was saved and monthly limit per category. |
| ⚙️ **Ajustes** (Settings, top button) | Names, currency (R$, €, US$), custom categories, automatic bill (Open Finance) and backup/sharing between devices. |

## Importing the bill

- **PDF (easiest):** the bill PDF sent by email or downloaded from the bank app. Works with one or two-column layouts and with password-protected PDFs (the password is asked on the spot and never stored). The app checks the sum against the bill total printed in the PDF and warns about any difference. Scanned PDFs (images) don't work; use CSV instead.
- **Nubank:** app → Cartão → Fatura → ⋯ → *Exportar fatura (CSV)* (arrives by email).
- **Other banks:** look for an "export statement/bill" option in **CSV** or **OFX** in the app or internet banking.
- Date, description and amount columns are detected automatically (`,` or `;`, `1.234,56` or `1,234.56`). Bill payments are ignored, refunds are handled and installments are recognized (`3/10`, `Parcela 3 de 10`).
- Importing the same file twice doesn't duplicate transactions.
- The bill month comes from the **due date** printed in the PDF (ignoring the "next due date"); without it, from the closing date or the purchase period, with a warning to double-check. If the chosen month already has transactions from another file, the app asks before merging.
- In **Cartão → Arquivos importados** (imported files) you can move a file to another month or undo just that import.
- **Refunds and credits** (ESTORNO, REFUND, REEMBOLSO, TAXFREE, INCLUSÃO, CRÉDITO DE…, DEVOLUÇÃO, CASHBACK) always **reduce** the bill, even when the bank prints the amount without a minus sign. Those without a category of their own go to ↩️ *Estornos & Créditos*.

## Automatic bill (Open Finance)

Instead of importing the PDF every month, the app can fetch card purchases by itself through Brazil's **Open Finance**, using [Meu Pluggy](https://meu.pluggy.ai) (free for personal use, up to 5 connections).

- Requests go through the Vercel function [`api/pluggy.js`](api/pluggy.js), because the Pluggy Client Secret can't live in the browser. The function stores nothing: it only passes the transactions on to the device.
- The route is protected by an access code (`APP_SYNC_TOKEN`) that stays only on the device (it's left out of backups).
- Each purchase's month comes from the bill reported by the bank (due date). Previous bill payments are ignored, refunds reduce the bill, and pending purchases show ⏳ and disappear if the bank cancels them.
- Bills already imported from a file are left untouched. A transaction deleted by hand doesn't come back on the next sync. Categories chosen by hand are kept.
- The app syncs when opened (at most every 6 hours) and has a **Atualizar** (Refresh) button on the Card tab. Meu Pluggy refreshes bank data once a day.
- Open Finance consent lasts 1 year; the app warns 30 days before it expires.
- **Ajustes → Fatura automática → "O que o banco mandou"** shows what the bank shared (account types and counts, no amounts) to help troubleshoot.

Step-by-step setup: ⚙️ Ajustes → *Fatura automática* → *Como configurar*. The required environment variables are listed in [`.env.example`](.env.example).

A sample file is available at [`exemplos/fatura-nubank-2026-12.csv`](exemplos/fatura-nubank-2026-12.csv).

> 🔒 **Privacy:** bill files are read only on the device and data lives in the browser's `localStorage`. The only exception is the automatic bill, which passes through the Vercel function without being stored. Personal adjustments (local stores, professionals, custom categories) go in a JSON file imported in Settings, never in the code. `.gitignore` keeps `.json` backups, `.ofx` and `.env` files out of commits: **never put real bills in the repository**.

## Everyday use

### Run locally
```bash
python3 -m http.server 8000
# open http://localhost:8000
```
(Double-clicking `index.html` also works, but then offline install isn't available.)

### Deploy (Vercel)
Connect the repository on **Vercel** (no build step, root folder). Every push to `main` deploys automatically, and the `api/` folder becomes the automatic-bill function. Environment variables are listed in [`.env.example`](.env.example).

Netlify, Cloudflare Pages or GitHub Pages can also host the app, but without the automatic bill.

### Install on iPhone
Open the link in **Safari** → Share → **Add to Home Screen**. It opens full screen and works offline.

### Use on two devices
For now each device keeps its own data. To sync: **Ajustes → Exportar backup** on one phone and **Importar (mesclar)** (import and merge) on the other; duplicate transactions are ignored.

## Project structure

```
index.html            # screens
styles.css            # look and feel (automatic light/dark, iOS style)
js/categories.js      # categories + automatic classification rules
js/importer.js        # PDF/CSV/OFX parsing
js/openfinance.js     # automatic bill (Open Finance)
api/pluggy.js         # Vercel function that talks to Pluggy
vendor/pdfjs/         # PDF.js (Mozilla, Apache-2.0), loaded only when a PDF is opened
js/store.js           # data (localStorage) + JSON backup
js/charts.js          # hand-made SVG charts, no libraries
js/analysis.js        # pattern analysis and bill projection (local statistics, no external AI)
js/demo.js            # sample data
js/app.js             # screen logic
sw.js, manifest.webmanifest, icons/  # PWA (installable/offline)
```

No build step: just HTML, CSS and JavaScript. The only library is PDF.js, bundled in `vendor/`.

## Roadmap

- [x] **Automatic bill** via Open Finance (Meu Pluggy).
- [ ] **Cloud sync** between devices (Supabase or Firebase, with login), replacing manual export/import.
- [ ] **iOS app:** wrap this PWA with Capacitor (reuses 100% of the code) or rewrite in SwiftUI using the same data format (`js/store.js`).
- [ ] Expense splitting ("who paid what") and settling up.
- [ ] Notification when the bill goes over the limit.
