# Finances Control

Painel visual para controlar **renda, despesas fixas e a fatura do cartão de crédito**, sozinho ou a dois.

Funciona no navegador do celular e do computador, pode ser **instalado na tela inicial do iPhone** (PWA) e foi estruturado para virar um app iOS nativo depois.

## O que ele faz

| Aba | Para quê |
|---|---|
| 📊 **Resumo** | **Teto da fatura** (verde → amarelo → vermelho, com histórico de 6 meses), quanto sobra no mês, alertas, para onde vai a renda, **onde estamos gastando mais** (ranking por categoria com % e variação vs. média; toque para ver estabelecimentos, histórico e maiores gastos), comparação dos últimos 6 meses e **parcelas já comprometidas**. |
| 💳 **Cartão** | Importa a fatura em **PDF**, CSV ou OFX, categoriza tudo automaticamente, permite corrigir a categoria (e aprender para os próximos), buscar, filtrar e lançar gastos manuais/parcelados. |
| 🧠 **Análise** | Histórico de **3, 6 ou 12 meses**: fatura mês a mês com as faixas, **mapa de calor por categoria** (onde o orçamento estoura todo mês), padrões detectados automaticamente (bola de neve de parcelamentos, categorias que estouram o limite ou estão subindo, “gotinhas” frequentes como delivery e Uber, assinaturas, picos, IOF) e um **plano para os próximos meses**: projeção da fatura (parcelas contratadas + média de gastos à vista + ritmo de novos parcelamentos) e simulador de cortes que pode virar limites por categoria. |
| 💰 **Renda & Fixas** | Renda de cada pessoa (recorrente ou avulsa) e contas fixas fora do cartão (aluguel, condomínio, luz…). |
| 🎯 **Metas** | Teto da fatura com faixas de alerta (amarelo e vermelho), % da renda para guardar, objetivo de economia com barra de progresso e previsão, registro do que foi guardado e limite mensal por categoria. |
| ⚙️ **Ajustes** (botão no topo) | Nomes, moeda (R$, €, US$), categorias próprias, fatura automática (Open Finance) e backup/compartilhamento entre aparelhos. |

## Como importar a fatura

- **PDF (mais fácil):** o PDF da fatura que chega por e-mail ou que o app do banco deixa baixar. Funciona com layout de uma ou duas colunas e com PDF protegido por senha (a senha é pedida na hora e não é guardada). O app confere a soma com o "total desta fatura" do PDF e avisa se houver diferença. PDFs escaneados (imagem) não funcionam, nesse caso use CSV.
- **Nubank:** app → Cartão → Fatura → ⋯ → *Exportar fatura (CSV)* (chega por e-mail).
- **Outros bancos:** procure “Exportar extrato/fatura” em **CSV** ou **OFX** no app ou internet banking.
- O app detecta sozinho as colunas de data, descrição e valor (`,` ou `;`, `1.234,56` ou `1,234.56`), ignora o “pagamento recebido”, trata estornos e reconhece parcelas (`3/10`, `Parcela 3 de 10`).
- Importar o mesmo arquivo duas vezes não duplica lançamentos.
- O mês da fatura vem do **vencimento** escrito no PDF (ignora "próximo vencimento"); sem ele, da data de fechamento ou do período das compras, com aviso para conferir. Se o mês escolhido já tiver lançamentos de outro arquivo, o app avisa antes de juntar.
- Em **Cartão → Arquivos importados** dá para mudar o mês de um arquivo ou desfazer só aquela importação.
- **Estornos e créditos** (ESTORNO, REFUND, REEMBOLSO, TAXFREE, INCLUSÃO, CRÉDITO DE…, DEVOLUÇÃO, CASHBACK) sempre **abatem** a fatura, mesmo quando o banco imprime o valor sem sinal de menos. Os que não têm categoria própria vão para ↩️ *Estornos & Créditos*.

## Fatura automática (Open Finance)

Em vez de importar o PDF todo mês, o app pode buscar as compras do cartão sozinho pelo **Open Finance**, usando o [Meu Pluggy](https://meu.pluggy.ai) (gratuito para uso pessoal, até 5 conexões).

- A busca passa pela função [`api/pluggy.js`](api/pluggy.js) na Vercel, porque o Client Secret da Pluggy não pode ficar no navegador. A função não guarda nada: só repassa os lançamentos para o aparelho.
- A rota é protegida por um código de acesso (`APP_SYNC_TOKEN`) que fica só no aparelho (fora do backup).
- O mês de cada compra vem da fatura informada pelo banco (vencimento). Pagamentos da fatura anterior são ignorados; estornos abatem; compras pendentes aparecem com ⏳ e somem se o banco cancelar.
- Faturas já importadas por arquivo não são mexidas. Lançamento apagado à mão não volta na próxima busca. A categoria escolhida à mão é mantida.
- O app busca sozinho ao abrir (no máximo a cada 6 h) e tem o botão **Atualizar** na aba Cartão. O Meu Pluggy atualiza os dados do banco uma vez por dia.
- A autorização do Open Finance vale 1 ano; o app avisa 30 dias antes de vencer.

Configuração passo a passo: ⚙️ Ajustes → *Fatura automática* → *Como configurar*. As variáveis estão em [`.env.example`](.env.example).

Há um arquivo de teste em [`exemplos/fatura-nubank-2026-12.csv`](exemplos/fatura-nubank-2026-12.csv).

> 🔒 **Privacidade:** arquivos de fatura são lidos só no aparelho e os dados ficam no `localStorage` do navegador. A única exceção é a fatura automática, que passa pela função da Vercel sem ser gravada. Ajustes pessoais (lojas, profissionais, categorias próprias) vão num arquivo JSON importado em Ajustes, nunca no código. O `.gitignore` impede que backups `.json`, `.ofx` e `.env` sejam commitados: **não coloque faturas reais no repositório**.

## Usar no dia a dia

### Rodar localmente
```bash
python3 -m http.server 8000
# abra http://localhost:8000
```
(Também abre com duplo clique no `index.html`, mas aí a instalação offline não funciona.)

### Publicar (Vercel)
Conecte o repositório na **Vercel** (sem build, pasta raiz). Cada push na `main` publica sozinho, e a pasta `api/` vira a função da fatura automática. As variáveis de ambiente estão em [`.env.example`](.env.example).

Netlify, Cloudflare Pages ou GitHub Pages também servem o app, mas sem a fatura automática.

### Instalar no iPhone
Abra o link no **Safari** → botão Compartilhar → **Adicionar à Tela de Início**. Abre em tela cheia e funciona offline.

### Usar em dois aparelhos
Hoje cada aparelho guarda os próprios dados. Para sincronizar: **Ajustes → Exportar backup** num celular e **Importar (mesclar)** no outro (lançamentos repetidos são ignorados).

## Estrutura

```
index.html            # telas
styles.css            # visual (claro/escuro automático, estilo iOS)
js/categories.js      # categorias + regras de classificação automática
js/importer.js        # leitura de PDF/CSV/OFX
js/openfinance.js     # fatura automática (Open Finance)
api/pluggy.js         # função da Vercel que conversa com a Pluggy
vendor/pdfjs/         # PDF.js (Mozilla, Apache-2.0), carregado só quando um PDF é aberto
js/store.js           # dados (localStorage) + backup JSON
js/charts.js          # gráficos SVG sem bibliotecas
js/analysis.js        # análise de padrões e projeção da fatura (estatística local, sem IA externa)
js/demo.js            # dados de exemplo
js/app.js             # lógica das telas
sw.js, manifest.webmanifest, icons/  # PWA (instalável/offline)
```

Sem etapa de build: é só HTML, CSS e JavaScript. A única biblioteca é o PDF.js, embutida em `vendor/`.

## Próximos passos (roadmap)

- [x] **Fatura automática** via Open Finance (Meu Pluggy).
- [ ] **Sincronização em nuvem** entre aparelhos (Supabase ou Firebase, com login), substituindo o export/import manual.
- [ ] **App iOS:** empacotar este PWA com Capacitor (reaproveita 100% do código) ou reescrever em SwiftUI usando o mesmo formato de dados (`js/store.js`).
- [ ] Divisão de gastos “quem pagou o quê” e acerto entre as pessoas.
- [ ] Notificação quando a fatura passar do limite.
