import {
  enrichWithItems,
  fetchOrdersInRange,
  filterByStatusMode,
  FetchOptions,
  OrderSummary,
  StatusMode,
} from '../ordersDataLayer'
import {
  newVsReturning,
  promoEffectiveness,
  salesByPeriod,
  topProductsABC,
} from '../reports'
import { AppContext } from '../types'

/**
 * Teto de segurança pros relatórios que precisam de Get Order (um request por
 * pedido). Acima disso a resposta avisa e pede um período menor — melhor que
 * martelar a OMS API e derrubar o Admin com 429.
 */
const ENRICH_CAP = 2000

type Grain = 'day' | 'week' | 'month'

interface ReportParams {
  start: Date
  end: Date
  grain: Grain
  options: FetchOptions
}

/** Valida e normaliza a query string comum a todos os relatórios. */
function parseParams(ctx: AppContext): ReportParams | null {
  const query = ctx.query as Record<string, string | undefined>
  const { from, to } = query

  const start = from ? new Date(from) : null
  const end = to ? new Date(to) : null

  if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
    ctx.status = 400
    ctx.body = { error: 'Parâmetros "from" e "to" devem ser datas ISO válidas, com from < to.' }
    return null
  }

  const statusMode = (query.statusMode || 'liquido') as StatusMode
  if (!['bruto', 'liquido', 'todos', 'custom'].includes(statusMode)) {
    ctx.status = 400
    ctx.body = { error: `statusMode inválido: ${statusMode}` }
    return null
  }

  const grain = (query.grain || 'day') as Grain
  if (!['day', 'week', 'month'].includes(grain)) {
    ctx.status = 400
    ctx.body = { error: `grain inválido: ${grain}` }
    return null
  }

  const options: FetchOptions = {
    statusMode,
    customStatuses: query.customStatuses ? query.customStatuses.split(',') : undefined,
    timezone: 'America/Sao_Paulo',
  }

  return { start, end, grain, options }
}

/** Busca única + recorte de status — o conjunto que todos os relatórios usam. */
async function fetchScoped(ctx: AppContext, params: ReportParams): Promise<OrderSummary[]> {
  const http = ctx.clients.oms.asHttpClient()
  const raw = await fetchOrdersInRange(http, params.start, params.end, params.options)
  return filterByStatusMode(raw, params.options)
}

export async function salesByPeriodHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  ctx.status = 200
  ctx.body = salesByPeriod(scoped, params.grain, params.options.timezone)
}

export async function newVsReturningHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  ctx.status = 200
  ctx.body = newVsReturning(scoped)
}

export async function topProductsHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  if (overEnrichCap(ctx, scoped)) return

  const withItems = await enrichWithItems(ctx.clients.oms.asHttpClient(), scoped, params.options)
  ctx.status = 200
  ctx.body = { produtos: topProductsABC(withItems), totalPedidos: scoped.length }
}

export async function promotionsHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  if (overEnrichCap(ctx, scoped)) return

  const withItems = await enrichWithItems(ctx.clients.oms.asHttpClient(), scoped, params.options)
  ctx.status = 200
  ctx.body = { ...promoEffectiveness(withItems), pedidosAnalisados: scoped.length }
}

/**
 * Responde 200 com um aviso estruturado quando o período tem pedidos demais
 * pra enriquecer com segurança. A UI mostra a mensagem e sugere período menor.
 */
function overEnrichCap(ctx: AppContext, scoped: OrderSummary[]): boolean {
  if (scoped.length <= ENRICH_CAP) return false
  ctx.status = 200
  ctx.body = {
    excedeuLimite: true,
    totalPedidos: scoped.length,
    limite: ENRICH_CAP,
    mensagem:
      `O período selecionado tem ${scoped.length} pedidos; este relatório detalha ` +
      `item a item e está limitado a ${ENRICH_CAP} pedidos por consulta. ` +
      `Selecione um período menor.`,
  }
  return true
}
