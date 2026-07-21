/**
 * Handlers das 4 rotas de relatório.
 * -----------------------------------------------------------------------------
 * A partir daqui a VTEX quase desaparece: o handler monta um `PlatformAdapter`,
 * pede os pedidos do intervalo, aplica o recorte de vendas e chama a agregação
 * do core. Trocar de plataforma é trocar a linha que instancia o adapter.
 * -----------------------------------------------------------------------------
 */
import { VtexAdapter } from '../adapters/vtex'
import {
  type CanonicalOrder,
  type DateRange,
  type Grain,
  type PlatformAdapter,
  type SalesScope,
  DEFAULT_TIMEZONE,
  filterByScope,
  newVsReturning,
  promoEffectiveness,
  salesByPeriod,
  topProductsABC,
} from '../core'
import { type AppContext } from '../types'

/**
 * Teto dos relatórios que precisam de detalhe de item (uma request por pedido).
 * Acima disso a resposta avisa e pede um período menor — melhor que martelar a
 * API e arriscar 429, que na VTEX chega a derrubar o Admin.
 *
 * É a limitação que um serviço standalone com banco próprio eliminaria, fazendo
 * sync incremental em vez de buscar item a item a cada consulta.
 */
const ENRICH_CAP = 2000

interface ReportParams {
  range: DateRange
  grain: Grain
  scope: SalesScope
  timezone: string
}

/** Valida e normaliza a query string comum a todas as rotas. */
function parseParams(ctx: AppContext): ReportParams | null {
  const query = ctx.query as Record<string, string | undefined>

  const start = query.from ? new Date(query.from) : null
  const end = query.to ? new Date(query.to) : null

  if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
    ctx.status = 400
    ctx.body = { error: 'Parâmetros "from" e "to" devem ser datas ISO válidas, com from < to.' }
    return null
  }

  // 'custom' foi removido junto com o filtro por lista de status da plataforma:
  // o recorte agora é canônico e vale igual para qualquer adapter.
  const scope = (query.statusMode || 'liquido') as SalesScope
  if (!['bruto', 'liquido', 'todos'].includes(scope)) {
    ctx.status = 400
    ctx.body = { error: `statusMode inválido: ${scope}` }
    return null
  }

  const grain = (query.grain || 'day') as Grain
  if (!['day', 'week', 'month'].includes(grain)) {
    ctx.status = 400
    ctx.body = { error: `grain inválido: ${grain}` }
    return null
  }

  return { range: { start, end }, grain, scope, timezone: DEFAULT_TIMEZONE }
}

/** O adapter da plataforma. Única linha que amarra o handler à VTEX. */
function adapterFor(ctx: AppContext): PlatformAdapter {
  return new VtexAdapter(ctx.clients.oms)
}

/** Busca única + recorte — o conjunto que todos os relatórios reusam. */
async function fetchScoped(
  ctx: AppContext,
  params: ReportParams
): Promise<CanonicalOrder[]> {
  const orders = await adapterFor(ctx).fetchOrders(params.range)
  return filterByScope(orders, params.scope)
}

export async function salesByPeriodHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  ctx.status = 200
  ctx.body = salesByPeriod(scoped, params.grain, params.timezone)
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

  const withItems = await adapterFor(ctx).enrichWithItems(scoped)
  ctx.status = 200
  ctx.body = { produtos: topProductsABC(withItems), totalPedidos: scoped.length }
}

export async function promotionsHandler(ctx: AppContext) {
  const params = parseParams(ctx)
  if (!params) return

  const scoped = await fetchScoped(ctx, params)
  if (overEnrichCap(ctx, scoped)) return

  const withItems = await adapterFor(ctx).enrichWithItems(scoped)
  ctx.status = 200
  ctx.body = { ...promoEffectiveness(withItems), pedidosAnalisados: scoped.length }
}

/**
 * Responde 200 com aviso estruturado quando o período tem pedidos demais para
 * enriquecer com segurança. A UI mostra a mensagem e sugere período menor.
 */
function overEnrichCap(ctx: AppContext, scoped: CanonicalOrder[]): boolean {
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
