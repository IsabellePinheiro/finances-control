# 💑 Finanças a Dois

Painel visual para o casal controlar **renda, despesas fixas e a fatura do cartão** — e voltar a juntar dinheiro.

Funciona no navegador do celular e do computador, pode ser **instalado na tela inicial do iPhone** (PWA) e foi estruturado para virar um app iOS nativo depois.

## O que ele faz

| Aba | Para quê |
|---|---|
| 📊 **Resumo** | Quanto sobra no mês, % da renda que vai para o cartão, alertas (fatura alta, limite estourado, meta de economia), para onde vai a renda, gastos por categoria vs. limite, comparação dos últimos 6 meses e **parcelas já comprometidas** nas próximas faturas. |
| 💳 **Cartão** | Importa a fatura (CSV ou OFX) exportada do app do banco, categoriza tudo automaticamente, permite corrigir a categoria (e aprender para os próximos), buscar, filtrar e lançar gastos manuais/parcelados. |
| 💰 **Renda & Fixas** | Salário de cada um (recorrente ou avulso) e contas fixas fora do cartão (aluguel, condomínio, luz…). |
| 🎯 **Metas** | % da renda para guardar, objetivo (ex.: casamento) com barra de progresso e previsão, registro do que foi guardado e limite mensal por categoria. |
| ⚙️ **Ajustes** | Nomes, moeda (R$, €, US$), backup/compartilhamento entre os dois celulares. |

## Como importar a fatura

- **Nubank:** app → Cartão → Fatura → ⋯ → *Exportar fatura (CSV)* (chega por e-mail).
- **Inter, C6, Itaú, Bradesco, Santander, bancos europeus:** procurem “Exportar extrato/fatura” em **CSV** ou **OFX** no internet banking.
- O app detecta sozinho as colunas de data, descrição e valor (`,` ou `;`, `1.234,56` ou `1,234.56`), ignora o “pagamento recebido”, trata estornos e reconhece parcelas (`3/10`, `Parcela 3 de 10`).
- Importar o mesmo arquivo duas vezes não duplica lançamentos.

Há um arquivo de teste em [`exemplos/fatura-nubank-2026-12.csv`](exemplos/fatura-nubank-2026-12.csv).

> 🔒 **Privacidade:** a fatura é lida só no aparelho; nada é enviado para servidor. Os dados ficam no `localStorage` do navegador. O `.gitignore` impede que backups `.json` e arquivos `.ofx` sejam commitados — **não coloquem faturas reais no repositório**.

## Usar no dia a dia

### Rodar localmente
```bash
python3 -m http.server 8000
# abra http://localhost:8000
```
(Também abre com duplo clique no `index.html`, mas aí a instalação offline não funciona.)

### Publicar (GitHub Pages)
1. *Settings → Pages → Deploy from a branch → `main` / root*.
2. Em repositório **privado**, o GitHub Pages exige plano pago (GitHub Pro/Team). Alternativas gratuitas que aceitam repo privado: **Netlify**, **Vercel** ou **Cloudflare Pages** (conectar o repo, sem build, pasta raiz).

### Instalar no iPhone
Abra o link no **Safari** → botão Compartilhar → **Adicionar à Tela de Início**. Abre em tela cheia e funciona offline.

### Compartilhar entre os dois
Hoje cada aparelho guarda os próprios dados. Para sincronizar: **Ajustes → Exportar backup** num celular e **Importar (mesclar)** no outro (lançamentos repetidos são ignorados).

## Estrutura

```
index.html            # telas
styles.css            # visual (claro/escuro automático, estilo iOS)
js/categories.js      # categorias + regras de classificação automática
js/importer.js        # leitura de CSV/OFX
js/store.js           # dados (localStorage) + backup JSON
js/charts.js          # gráficos SVG sem bibliotecas
js/demo.js            # dados de exemplo
js/app.js             # lógica das telas
sw.js, manifest.webmanifest, icons/  # PWA (instalável/offline)
```

Sem dependências e sem etapa de build: é só HTML, CSS e JavaScript.

## Próximos passos (roadmap)

- [ ] **Sincronização em nuvem** entre os dois (Supabase ou Firebase, com login) — substitui o export/import manual.
- [ ] **Puxar a fatura automaticamente** via Open Finance (no Brasil: agregadores como Pluggy ou Belvo; na Europa: GoCardless Bank Account Data / Nordigen). Exige backend e consentimento no banco.
- [ ] **App iOS:** empacotar este PWA com Capacitor (reaproveita 100% do código) ou reescrever em SwiftUI usando o mesmo formato de dados (`js/store.js`).
- [ ] Divisão de gastos “quem pagou o quê” e acerto entre os dois.
- [ ] Notificação quando a fatura passar do limite.
