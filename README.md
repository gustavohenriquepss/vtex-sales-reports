# VTEX Sales Reports

App nativo de **Admin VTEX IO** com relatórios de vendas simples e confiáveis
para PMEs. Open-source: clone, aponte para a sua conta e use — sem contrato,
sem App Store, sem servidor próprio.

> **Por que este app existe:** o Admin da VTEX mostra pedidos, mas responder
> "quanto vendi por mês, quais produtos carregam a receita, quantos clientes
> voltam e quanto custam minhas promoções" exige exportar planilhas na mão.
> Este app responde essas quatro perguntas direto no Admin, com exportação CSV.

## Os quatro relatórios

| Relatório | O que responde | Custo de consulta |
|---|---|---|
| **Vendas por período** | Faturamento, pedidos e ticket médio por dia/semana/mês; quebras por meio de pagamento e por seller | Leve |
| **Novos vs. recorrentes** | Clientes de primeira compra vs. repetidos e taxa de recompra | Leve |
| **Top produtos + Curva ABC** | Quais produtos concentram a receita, com classe A/B/C | Pesado (detalha item a item) |
| **Efetividade de promoções** | Quanto de receita andou com desconto e quanto o desconto custou | Pesado (detalha item a item) |

## Decisões de produto (e por quê)

Estas decisões estão travadas no código — mudá-las quebra a confiabilidade dos
números:

1. **Dinheiro vem em centavos da API.** Toda conversão passa por `toReais()`.
   R$149,90 chega como `14990`; esquecer isso infla a receita 100×.
2. **"O que conta como venda" é decisão de negócio, explícita no filtro.**
   - **Bruto** = tudo que teve pagamento aprovado (inclui pedidos cancelados
     *depois* do pagamento).
   - **Líquido** = bruto menos cancelados. *(default)*
   - **Todos** = sem filtro.
   O filtro é por **exclusão** (remove não-pagos/cancelados), então status
   customizados do seu workflow não somem silenciosamente do relatório.
3. **Produtos agrupam por `productId`, não por SKU.** Tamanhos P e M do mesmo
   produto contam juntos — senão a curva ABC mente.
4. **Datas truncam em America/Sao_Paulo** antes do bucket diário. A venda das
   22h não vira "venda de amanhã".

## Limitações declaradas (da plataforma, não escondemos)

- **Teto de 3.000 pedidos por consulta** da List Orders (30 páginas × 100).
  O app contorna fatiando o intervalo de datas recursivamente até cada fatia
  caber. Caso degenerado (um mesmo instante com >3.000 pedidos) é logado e
  truncado — irreal para PME.
- **Janela de ~24 meses** da Orders API. No relatório de novos vs. recorrentes,
  um cliente cuja primeira compra é mais antiga que isso aparece como "novo".
  O próprio relatório declara esse limite.
- **Relatórios pesados têm teto de 2.000 pedidos por consulta** (um Get Order
  por pedido; acima disso o risco de rate-limit 429 derruba até o Admin). A UI
  avisa e sugere um período menor.
- Este é um app de **relatórios**: ele lê, agrega e exporta. Não faz detecção de
  anomalia, recomendação nem dashboard em tempo real — por design.

## Instalação (caminho open-source)

Pré-requisitos: [VTEX IO CLI](https://developers.vtex.com/docs/guides/vtex-io-documentation-vtex-io-cli-install)
e uma conta VTEX com acesso de admin.

```bash
git clone https://github.com/gustavohenriquepss/vtex-sales-reports
cd vtex-sales-reports
# 1. Troque "vendor" no manifest.json pelo nome da SUA conta VTEX
# 2. Faça login e crie um workspace
vtex login {sua-conta}
vtex use {seu-workspace}
# 3. Suba o app
vtex link
```

O app aparece no menu do Admin em **Pedidos → Relatórios de Vendas**
(`/admin/app/sales-reports`).

### Permissões

As consultas usam a sessão do usuário logado no Admin. O usuário precisa do
recurso **OMS - View order** (presente nos perfis *OMS - Full access* e
*Checkout Admin*). Sem ele, as rotas respondem 401.

> Nota: os builders de admin já foram marcados como *closed beta*; desde a
> [nota de release da VTEX](https://developers.vtex.com/updates/release-notes/application-form-to-access-vtex-io-builders-is-no-longer-required),
> o formulário de acesso não é mais necessário e os builders estão publicamente
> disponíveis.

## Arquitetura

O backend é **ports & adapters**: a lógica de relatórios não conhece VTEX, e a
VTEX entra por uma porta bem definida.

```
manifest.json          # 4 builders: admin, react, node, messages
├── admin/             # entrada no menu + rota /admin/app/sales-reports
├── react/             # UI com vtex.styleguide (Tabs, Table, DatePicker…)
├── node/
│   ├── core/                # ── PLATAFORMA-AGNÓSTICO ──────────────────
│   │   ├── types.ts         # modelo canônico de pedido (a fronteira)
│   │   ├── adapter.ts       # interface PlatformAdapter (a porta)
│   │   ├── reports.ts       # as 4 agregações
│   │   ├── scope.ts         # recorte bruto/líquido/todos
│   │   ├── money.ts         # unidades mínimas inteiras
│   │   └── time.ts          # truncamento por fuso
│   ├── adapters/vtex/       # ── ESPECÍFICO DA VTEX ────────────────────
│   │   ├── mapper.ts        # formato cru da OMS → canônico
│   │   ├── orders.ts        # paginação + fatiamento do teto de 3.000
│   │   └── http.ts          # seam de transporte (IO ou standalone)
│   ├── clients/oms.ts       # transporte no runtime IO (JanusClient)
│   └── middlewares/         # auth guard + handlers das 4 rotas
└── messages/          # i18n pt/en
```

**Nada em `core/` importa VTEX.** A única forma de entrar é pelo modelo
canônico, alimentado por um `PlatformAdapter`. Consequências práticas:

- Suportar outra plataforma (Shopify, Nuvemshop, Tray, WooCommerce) é escrever
  um adapter novo — os relatórios, o recorte e os testes não mudam.
- Rodar isto como **serviço standalone** em vez de app IO é trocar
  `clients/oms.ts` (transporte com sessão do Admin) por um cliente com
  appKey/appToken. O adapter e o core seguem intactos.
- `core/` é o candidato natural a virar pacote próprio. Hoje mora dentro de
  `node/` porque o builder da VTEX IO processa a própria pasta e não alcançaria
  um diretório irmão na raiz.

O fluxo por requisição: busca os pedidos do período **uma vez**, aplica o
recorte **uma vez**, e agrega. Relatórios de item (ABC, promoções) enriquecem
via Get Order com concorrência baixa para respeitar rate limits.

### Duas invariantes que o modelo canônico protege

1. **Dinheiro soma em unidade mínima inteira** e só vira decimal na resposta —
   nunca acumula erro de float. Adapters de plataformas que mandam string
   decimal (`"149.90"`) convertem na entrada, via `parseDecimalToMinor`.
2. **Status desconhecido é mapeado para `paid`.** O recorte é por exclusão, então
   um status customizado do workflow da loja nunca some silenciosamente do
   relatório.

### Rotas do serviço

| Rota | Relatório |
|---|---|
| `GET /_v/sales-reports/sales-by-period?from&to&statusMode&grain` | Vendas por período |
| `GET /_v/sales-reports/new-vs-returning?from&to&statusMode` | Novos vs. recorrentes |
| `GET /_v/sales-reports/top-products?from&to&statusMode` | Top produtos + ABC |
| `GET /_v/sales-reports/promotions?from&to&statusMode` | Efetividade de promoções |

## Desenvolvimento

Os testes rodam no **test runner nativo do Node** (`node:test`) direto sobre os
fontes `.ts`, sem transpilar e **sem dependência externa** — a lógica de
agregação não importa nada além de módulos internos, então não precisa de
`npm install` para testar. Requer Node ≥ 22.18 (execução nativa de TypeScript).

```bash
cd node
# roda os 4 relatórios sobre pedidos sintéticos e imprime o resultado (sem VTEX)
npm run demo      # = node --import ./register-ts.mjs demo.ts
# testes da lógica de agregação (sem rede, fixtures 100% sintéticas)
npm test          # = node --import ./register-ts.mjs --test
# type-check (esse sim precisa das typings: npm install antes)
npm install && npm run typecheck
```

> **Rodar o app inteiro** (a tela no Admin) exige um workspace VTEX — o builder
> IO não tem servidor local, o código roda na infra da VTEX via `vtex link`
> (ver [Instalação](#instalação-caminho-open-source)). O `npm run demo` acima
> existe justamente para provar o motor de relatórios sem precisar de conta VTEX.

Um pequeno resolve hook (`ts-resolve.mjs`, ~15 linhas, só `node:module`)
permite que o runner nativo siga os imports sem extensão dos fontes — que
existem porque quem os compila em produção é o builder da VTEX, não o Node.

## Privacidade

Pedidos carregam dados pessoais (nome, e-mail, endereço). Postura deste app:

- **Nada é persistido.** O serviço agrega em memória por requisição e devolve
  apenas números agregados; nenhum dado de pedido é gravado em lugar algum.
- **A UI nunca exibe dados pessoais** — só agregados (contagens, somas, médias).
- **O repositório nunca contém dados reais.** Fixtures de teste são 100%
  sintéticas (`cliente1@example.com`).
- O acesso às rotas exige sessão de admin com permissão de OMS.

## Licença

[MIT](LICENSE)
