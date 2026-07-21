/**
 * demo.ts — roda o pipeline inteiro sobre pedidos SINTÉTICOS, sem VTEX.
 *
 * Começa no formato CRU da Orders API da VTEX, passa pelo adapter (tradução
 * para o modelo canônico) e termina nos 4 relatórios do core. É o caminho real
 * de produção, trocando só o transporte HTTP por dados em memória.
 *
 *   node --import ./register-ts.mjs demo.ts
 */
import { mapVtexOrder } from './adapters/vtex'
import { type VtexOrderSummary } from './adapters/vtex'
import {
  filterByScope,
  newVsReturning,
  promoEffectiveness,
  salesByPeriod,
  topProductsABC,
  toMajor,
} from './core'

// ----------------------------------------------------------------------------
// Pedidos no formato CRU da VTEX (valores em CENTAVOS, status do workflow VTEX).
// Exercita: virada de dia em BRT, mix de status (inclusive um CUSTOMIZADO),
// agrupamento por productId (P e M) e desconto listPrice vs price.
// ----------------------------------------------------------------------------
const rawOrders: VtexOrderSummary[] = [
  {
    orderId: 'o1',
    creationDate: '2026-01-15T12:00:00Z', // 09h BRT -> dia 15
    status: 'invoiced',
    value: 40000,
    paymentNames: 'Visa',
    sellerNames: ['loja-principal'],
    clientEmail: 'ana@example.com',
    items: [
      { id: 'sku-camiseta-P', productId: 'prod-camiseta', name: 'Camiseta Básica', quantity: 1, price: 40000, listPrice: 50000 },
    ],
  },
  {
    orderId: 'o2',
    creationDate: '2026-01-16T01:00:00Z', // 22h BRT do dia 15 -> conta no dia 15
    status: 'invoiced',
    value: 15000,
    paymentNames: 'Pix',
    sellerNames: ['loja-principal'],
    clientEmail: 'ana@example.com', // 2º pedido da Ana -> recorrente
    items: [
      { id: 'sku-calca-42', productId: 'prod-calca', name: 'Calça Jeans', quantity: 2, price: 7500, listPrice: 7500 },
    ],
  },
  {
    orderId: 'o3',
    creationDate: '2026-01-16T12:00:00Z', // 09h BRT -> dia 16
    status: 'aguardando-conferencia-fiscal', // STATUS CUSTOMIZADO da loja
    value: 40000,
    paymentNames: 'Visa',
    sellerNames: ['seller-parceiro'],
    clientEmail: 'bruno@example.com',
    items: [
      { id: 'sku-camiseta-M', productId: 'prod-camiseta', name: 'Camiseta Básica', quantity: 1, price: 40000, listPrice: 40000 },
      { id: 'sku-meia', productId: 'prod-meia', name: 'Meia Esportiva', quantity: 2, price: 2500, listPrice: 4000 },
    ],
  },
  {
    orderId: 'o4',
    creationDate: '2026-01-16T15:00:00Z',
    status: 'canceled',
    value: 99900,
    paymentNames: 'Boleto',
    sellerNames: ['loja-principal'],
    clientEmail: 'carla@example.com',
    items: [{ id: 'sku-x', productId: 'prod-x', name: 'Produto Cancelado', quantity: 1, price: 99900 }],
  },
  {
    orderId: 'o5',
    creationDate: '2026-01-16T16:00:00Z',
    status: 'payment-pending',
    value: 12300,
    paymentNames: 'Pix',
    sellerNames: ['loja-principal'],
    clientEmail: 'diego@example.com',
    items: [{ id: 'sku-y', productId: 'prod-y', name: 'Produto Pendente', quantity: 1, price: 12300 }],
  },
]

// ----------------------------------------------------------------------------
// Pipeline: adapter traduz -> core recorta -> core agrega.
// ----------------------------------------------------------------------------
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const line = (s: string) => console.log(s)
const rule = () => line('─'.repeat(70))

line('\n═══ 1. ADAPTER: formato cru da VTEX -> modelo canônico ═══')
const orders = rawOrders.map(mapVtexOrder)
for (const o of orders) {
  line(`  ${o.orderId}  ${String(o.rawStatus).padEnd(32)} -> ${o.status.padEnd(9)} ${brl(toMajor(o.totalMinor))}`)
}
line('  ^ note: o status customizado da loja virou "paid" — o mapeamento é por')
line('    EXCLUSÃO, então nenhum pedido some do relatório por status desconhecido.')

line('')
line('═══ 2. CORE: recorte de vendas ═══')
const scoped = filterByScope(orders, 'liquido')
line(`  Recorte "líquido": ${orders.length} -> ${scoped.length} pedidos (fora: canceled o4, pending o5)`)

rule()
line('3) VENDAS POR PERÍODO  (grão: dia, fuso America/Sao_Paulo)')
rule()
const vendas = salesByPeriod(scoped, 'day')
line(`Faturamento: ${brl(vendas.totalFaturamento)}  |  Pedidos: ${vendas.totalPedidos}  |  Ticket médio: ${brl(vendas.ticketMedioGeral)}`)
for (const l of vendas.linhas) {
  line(`  ${l.bucket}   ${brl(l.faturamento).padStart(12)}   ${l.pedidos} ped   ticket ${brl(l.ticketMedio)}`)
}
line('  ^ note: o2 (01h UTC do dia 16) caiu no dia 15 — virada de fuso BRT')
line('Por pagamento: ' + vendas.porPagamento.map((p) => `${p.metodo} ${brl(p.faturamento)}`).join('  |  '))
line('Por seller:    ' + vendas.porSeller.map((s) => `${s.seller} ${brl(s.faturamento)}`).join('  |  '))

rule()
line('4) TOP PRODUTOS + CURVA ABC  (agrupado por productId)')
rule()
for (const p of topProductsABC(scoped)) {
  line(`  [${p.classe}] ${p.nome.padEnd(16)} ${brl(p.receita).padStart(12)}  qtd ${p.quantidade}  em ${p.pedidos} ped  (acum ${p.percentualAcumulado}%)`)
}
line('  ^ note: camiseta P (o1) + M (o3) somadas numa linha só, por productId')

rule()
line('5) NOVOS vs. RECORRENTES')
rule()
const clientes = newVsReturning(scoped)
line(`  Novos: ${clientes.novos}  |  Recorrentes: ${clientes.recorrentes}  |  Recompra: ${clientes.taxaRecompra}%`)
line(`  aviso: ${clientes.aviso}`)

rule()
line('6) EFETIVIDADE DE PROMOÇÕES')
rule()
const promo = promoEffectiveness(scoped)
line(`  Bruta (de): ${brl(promo.receitaBrutaSemDesconto)}  |  Líquida (por): ${brl(promo.receitaLiquida)}`)
line(`  Desconto: ${brl(promo.descontoTotal)}  |  Médio: ${promo.percentualDescontoMedio}%  |  Pedidos c/ desconto: ${promo.pedidosComDesconto}`)
line('')
