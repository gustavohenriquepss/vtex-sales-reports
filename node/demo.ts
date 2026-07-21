/**
 * demo.ts — roda o motor de relatórios sobre pedidos SINTÉTICOS, sem VTEX.
 *
 * O app completo precisa de um workspace VTEX (o builder não tem servidor
 * local). Mas a lógica de agregação — data layer + os 4 relatórios — é pura e
 * roda em qualquer Node. Este script alimenta o pipeline com pedidos fictícios
 * e imprime os quatro relatórios, exatamente como o backend responderia.
 *
 *   node --import ./register-ts.mjs demo.ts
 */
import { type OrderSummary, filterByStatusMode } from './ordersDataLayer'
import {
  newVsReturning,
  promoEffectiveness,
  salesByPeriod,
  topProductsABC,
} from './reports'

// ----------------------------------------------------------------------------
// Pedidos sintéticos (valores EM CENTAVOS, como a Orders API entrega).
// Exercita: virada de dia em BRT, mix de status, pagamentos/sellers,
// agrupamento por productId (P e M) e desconto listPrice vs price.
// ----------------------------------------------------------------------------
const orders: OrderSummary[] = [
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
    status: 'invoiced',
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
    status: 'canceled', // some no recorte líquido
    value: 99900,
    paymentNames: 'Boleto',
    sellerNames: ['loja-principal'],
    clientEmail: 'carla@example.com',
    items: [{ id: 'sku-x', productId: 'prod-x', name: 'Produto Cancelado', quantity: 1, price: 99900 }],
  },
  {
    orderId: 'o5',
    creationDate: '2026-01-16T16:00:00Z',
    status: 'payment-pending', // some em bruto e em líquido
    value: 12300,
    paymentNames: 'Pix',
    sellerNames: ['loja-principal'],
    clientEmail: 'diego@example.com',
    items: [{ id: 'sku-y', productId: 'prod-y', name: 'Produto Pendente', quantity: 1, price: 12300 }],
  },
]

// ----------------------------------------------------------------------------
// Pipeline (idêntico ao dos handlers): recorta por status, depois agrega.
// ----------------------------------------------------------------------------
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const line = (s: string) => console.log(s)
const rule = () => line('─'.repeat(64))

line('\n═══ ENTRADA ═══')
line(`${orders.length} pedidos sintéticos (2 invoiced válidos + 1 invoiced + 1 canceled + 1 pending)`)

const scoped = filterByStatusMode(orders, { statusMode: 'liquido' })
line(`\nRecorte "líquido" -> ${scoped.length} pedidos (removidos: canceled o4, pending o5)`)

rule()
line('1) VENDAS POR PERÍODO  (grão: dia, fuso America/Sao_Paulo)')
rule()
const vendas = salesByPeriod(scoped, 'day')
line(`Faturamento total: ${brl(vendas.totalFaturamento)}  |  Pedidos: ${vendas.totalPedidos}  |  Ticket médio: ${brl(vendas.ticketMedioGeral)}`)
line('Por dia:')
for (const l of vendas.linhas) {
  line(`  ${l.bucket}   ${brl(l.faturamento).padStart(12)}   ${l.pedidos} ped   ticket ${brl(l.ticketMedio)}`)
}
line('  ^ note: o pedido o2 (01h UTC do dia 16) caiu no dia 15 — virada de fuso BRT')
line('Por pagamento:')
for (const p of vendas.porPagamento) line(`  ${p.metodo.padEnd(10)} ${brl(p.faturamento)}  (${p.pedidos})`)
line('Por seller:')
for (const s of vendas.porSeller) line(`  ${s.seller.padEnd(16)} ${brl(s.faturamento)}  (${s.pedidos})`)

rule()
line('2) TOP PRODUTOS + CURVA ABC  (agrupado por productId)')
rule()
const abc = topProductsABC(scoped)
for (const p of abc) {
  line(`  [${p.classe}] ${p.nome.padEnd(16)} ${brl(p.receita).padStart(12)}  qtd ${p.quantidade}  em ${p.pedidos} ped  (acum ${p.percentualAcumulado}%)`)
}
line('  ^ note: camiseta P (o1) + M (o3) somadas numa linha só, por productId')

rule()
line('3) NOVOS vs. RECORRENTES')
rule()
const clientes = newVsReturning(scoped)
line(`  Novos: ${clientes.novos}  |  Recorrentes: ${clientes.recorrentes}  |  Taxa de recompra: ${clientes.taxaRecompra}%`)
line(`  (Ana comprou em o1 e o2 -> recorrente; Bruno -> novo)`)
line(`  aviso: ${clientes.aviso}`)

rule()
line('4) EFETIVIDADE DE PROMOÇÕES')
rule()
const promo = promoEffectiveness(scoped)
line(`  Receita bruta (de): ${brl(promo.receitaBrutaSemDesconto)}  |  Líquida (por): ${brl(promo.receitaLiquida)}`)
line(`  Desconto total: ${brl(promo.descontoTotal)}  |  Desconto médio: ${promo.percentualDescontoMedio}%  |  Pedidos c/ desconto: ${promo.pedidosComDesconto}`)
line('')
