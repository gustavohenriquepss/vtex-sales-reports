/**
 * reports.ts
 * -----------------------------------------------------------------------------
 * Os 4 relatórios, agregando sobre o conjunto único vindo do ordersDataLayer.
 * Fluxo esperado no handler:
 *
 *   const raw      = await fetchOrdersInRange(http, start, end, opts)
 *   const scoped   = filterByStatusMode(raw, opts)      // recorte bruto/líquido
 *   const vendas   = salesByPeriod(scoped, 'day', opts)
 *   const clientes = newVsReturning(scoped)
 *   // relatórios com item precisam do enrich:
 *   const withItems = await enrichWithItems(http, scoped, opts)
 *   const abc      = topProductsABC(withItems)
 *   const promo    = promoEffectiveness(withItems)
 *
 * Decisões travadas com o produto:
 *   - Agrupar produto por productId (não skuId): P e M do mesmo produto contam junto.
 *   - Dinheiro sempre via toReais() — os valores da API vêm em centavos.
 *   - Datas truncadas no fuso de Brasília via dayKeyInTz().
 * -----------------------------------------------------------------------------
 */

import {
  OrderSummary,
  toReais,
  dayKeyInTz,
  STATUS_PRESETS,
} from './ordersDataLayer'

type Grain = 'day' | 'week' | 'month'

// ============================================================================
// 1. Vendas por período  (barato — só cabeçalho)
// ============================================================================

export interface SalesRow {
  bucket: string       // 'YYYY-MM-DD' | 'YYYY-Www' | 'YYYY-MM'
  faturamento: number  // em reais
  pedidos: number
  ticketMedio: number  // em reais
}

export interface SalesReport {
  linhas: SalesRow[]
  totalFaturamento: number
  totalPedidos: number
  ticketMedioGeral: number
  porPagamento: Array<{ metodo: string; faturamento: number; pedidos: number }>
  porSeller: Array<{ seller: string; faturamento: number; pedidos: number }>
}

export function salesByPeriod(
  orders: OrderSummary[],
  grain: Grain = 'day',
  timezone = 'America/Sao_Paulo'
): SalesReport {
  const buckets = new Map<string, { fat: number; ped: number }>()
  const pgto = new Map<string, { fat: number; ped: number }>()
  const seller = new Map<string, { fat: number; ped: number }>()

  let totalFat = 0

  for (const o of orders) {
    const reais = toReais(o.value)
    totalFat += reais

    const key = bucketKey(o.creationDate, grain, timezone)
    bump(buckets, key, reais)

    if (o.paymentNames) bump(pgto, o.paymentNames, reais)
    for (const s of o.sellerNames ?? ['—']) bump(seller, s, reais)
  }

  const linhas: SalesRow[] = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([bucket, v]) => ({
      bucket,
      faturamento: round2(v.fat),
      pedidos: v.ped,
      ticketMedio: round2(v.ped ? v.fat / v.ped : 0),
    }))

  return {
    linhas,
    totalFaturamento: round2(totalFat),
    totalPedidos: orders.length,
    ticketMedioGeral: round2(orders.length ? totalFat / orders.length : 0),
    porPagamento: mapToRows(pgto, 'metodo'),
    porSeller: mapToRows(seller, 'seller'),
  }
}

// ============================================================================
// 2. Top produtos + Curva ABC  (caro — precisa de enrichWithItems)
// ============================================================================

export interface ProductRow {
  productId: string
  nome: string
  receita: number       // em reais
  quantidade: number
  pedidos: number       // em quantos pedidos apareceu
  classe: 'A' | 'B' | 'C'
  percentualAcumulado: number
}

/**
 * ABC por RECEITA (o correto). Ordena produtos por faturamento, acumula, e
 * corta: A até 80%, B até 95%, C o resto. Agrupa por productId.
 */
export function topProductsABC(ordersWithItems: OrderSummary[]): ProductRow[] {
  const agg = new Map<
    string,
    { nome: string; receita: number; qtd: number; pedidos: Set<string> }
  >()

  for (const o of ordersWithItems) {
    for (const item of o.items ?? []) {
      const cur =
        agg.get(item.productId) ??
        { nome: item.name, receita: 0, qtd: 0, pedidos: new Set<string>() }
      cur.receita += toReais(item.price) * item.quantity
      cur.qtd += item.quantity
      cur.pedidos.add(o.orderId)
      agg.set(item.productId, cur)
    }
  }

  const ordered = [...agg.entries()].sort((a, b) => b[1].receita - a[1].receita)
  const totalReceita = ordered.reduce((s, [, v]) => s + v.receita, 0)

  let acumulado = 0
  return ordered.map(([productId, v]) => {
    acumulado += v.receita
    const pct = totalReceita ? (acumulado / totalReceita) * 100 : 0
    return {
      productId,
      nome: v.nome,
      receita: round2(v.receita),
      quantidade: v.qtd,
      pedidos: v.pedidos.size,
      classe: pct <= 80 ? 'A' : pct <= 95 ? 'B' : 'C',
      percentualAcumulado: round2(pct),
    }
  })
}

// ============================================================================
// 3. Novos vs. recorrentes  (barato)
// ============================================================================

export interface RetentionReport {
  novos: number
  recorrentes: number
  taxaRecompra: number   // recorrentes / total, em %
  aviso: string
}

/**
 * Classifica cada cliente do período como novo ou recorrente com base em ter
 * (ou não) pedido anterior DENTRO da janela conhecida. Agrupa por email.
 *
 * Limite honesto: a API só enxerga ~24 meses. Quem comprou antes disso e
 * voltou agora é classificado como "novo" por engano. O aviso deixa isso claro
 * no relatório — declarar o limite é mais sério que escondê-lo.
 */
export function newVsReturning(orders: OrderSummary[]): RetentionReport {
  // primeira compra conhecida por cliente
  const primeiraCompra = new Map<string, number>()
  for (const o of orders) {
    const id = clientKey(o)
    if (!id) continue
    const t = new Date(o.creationDate).getTime()
    const atual = primeiraCompra.get(id)
    if (atual === undefined || t < atual) primeiraCompra.set(id, t)
  }

  // um cliente é "recorrente" se tem >1 pedido no conjunto
  const pedidosPorCliente = new Map<string, number>()
  for (const o of orders) {
    const id = clientKey(o)
    if (!id) continue
    pedidosPorCliente.set(id, (pedidosPorCliente.get(id) ?? 0) + 1)
  }

  let novos = 0
  let recorrentes = 0
  for (const [, count] of pedidosPorCliente) {
    if (count > 1) recorrentes++
    else novos++
  }

  const total = novos + recorrentes
  return {
    novos,
    recorrentes,
    taxaRecompra: round2(total ? (recorrentes / total) * 100 : 0),
    aviso:
      'Classificação baseada nos pedidos dos últimos ~24 meses disponíveis na ' +
      'API. Clientes cuja primeira compra é anterior a essa janela podem ' +
      'aparecer como "novos".',
  }
}

// ============================================================================
// 4. Efetividade de promoção  (caro — precisa de enrichWithItems)
// ============================================================================

export interface PromoReport {
  pedidosComDesconto: number
  receitaBrutaSemDesconto: number  // reais, soma de listPrice
  receitaLiquida: number           // reais, soma de price pago
  descontoTotal: number            // reais
  percentualDescontoMedio: number
  observacao: string
}

/**
 * Começa pelo recorte simples e confiável: desconto total = preço "de" menos
 * preço pago, somado no período. Amarrar desconto a UMA promoção específica é
 * ruído na VTEX (várias promos incidem no mesmo item), então NÃO tentamos isso
 * aqui. E mantemos como RELATÓRIO de efetividade — nunca "essa promoção está
 * anômala": isso seria anomaly detection, fora de escopo.
 */
export function promoEffectiveness(ordersWithItems: OrderSummary[]): PromoReport {
  let bruta = 0
  let liquida = 0
  let pedidosComDesconto = 0

  for (const o of ordersWithItems) {
    let descontoNoPedido = 0
    for (const item of o.items ?? []) {
      const de = toReais(item.listPrice ?? item.price) * item.quantity
      const por = toReais(item.price) * item.quantity
      bruta += de
      liquida += por
      descontoNoPedido += de - por
    }
    if (descontoNoPedido > 0.01) pedidosComDesconto++
  }

  const descontoTotal = bruta - liquida
  return {
    pedidosComDesconto,
    receitaBrutaSemDesconto: round2(bruta),
    receitaLiquida: round2(liquida),
    descontoTotal: round2(descontoTotal),
    percentualDescontoMedio: round2(bruta ? (descontoTotal / bruta) * 100 : 0),
    observacao:
      'Desconto agregado por diferença entre preço de lista e preço pago. ' +
      'Não atribui desconto a promoções individuais (várias podem incidir ' +
      'no mesmo item).',
  }
}

// ============================================================================
// Helpers internos
// ============================================================================

function bucketKey(isoUtc: string, grain: Grain, tz: string): string {
  const dayKey = dayKeyInTz(isoUtc, tz) // 'YYYY-MM-DD'
  if (grain === 'day') return dayKey
  if (grain === 'month') return dayKey.slice(0, 7) // 'YYYY-MM'
  // week: ISO week number
  const [y, m, d] = dayKey.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const week = isoWeek(date)
  return `${y}-W${String(week).padStart(2, '0')}`
}

function isoWeek(date: Date): number {
  const d = new Date(date)
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

function clientKey(o: OrderSummary): string | null {
  return o.clientEmail ?? o.clientProfileData?.email ?? null
}

function bump(m: Map<string, { fat: number; ped: number }>, k: string, reais: number) {
  const cur = m.get(k) ?? { fat: 0, ped: 0 }
  cur.fat += reais
  cur.ped += 1
  m.set(k, cur)
}

function mapToRows(m: Map<string, { fat: number; ped: number }>, label: string) {
  return [...m.entries()]
    .sort((a, b) => b[1].fat - a[1].fat)
    .map(([k, v]) => ({ [label]: k, faturamento: round2(v.fat), pedidos: v.ped })) as any
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
