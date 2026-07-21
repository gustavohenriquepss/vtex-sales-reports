/**
 * ordersDataLayer.ts
 * -----------------------------------------------------------------------------
 * Camada de busca de dados de pedidos VTEX. É o alicerce compartilhado pelos 4
 * relatórios: puxa os pedidos do período UMA vez e serve o mesmo conjunto pra
 * todos. Não faça uma busca por relatório.
 *
 * Resolve os dois problemas estruturais da Orders API da VTEX:
 *   1. Teto de paginação: a List Orders retorna no máximo 30 páginas.
 *      Com per_page=100, isso é 3.000 pedidos por query de filtro, e ponto.
 *      Passou disso, a API não entrega. Resolvemos fatiando o intervalo de
 *      datas recursivamente até cada fatia caber em 3.000.
 *   2. Detalhe de itens (SKU/quantidade/preço) NÃO vem na List: só no Get Order,
 *      um pedido por vez. Relatórios que precisam de item (top produtos, ABC,
 *      promoção) usam enrichWithItems(), com concorrência limitada.
 *
 * Adapte o `httpGet` pro cliente do seu builder node (@vtex/api / @vtex/clients)
 * ou um axios com appKey/appToken. A lógica de negócio abaixo não muda.
 * -----------------------------------------------------------------------------
 */

// ============================================================================
// Tipos
// ============================================================================

/** Pedido na versão RESUMIDA, como vem da List Orders. */
export interface OrderSummary {
  orderId: string
  creationDate: string        // ISO em UTC
  status: string              // ex: 'invoiced', 'canceled', 'payment-approved'
  value: number               // EM CENTAVOS. R$149,90 chega como 14990
  totalValue?: number         // idem, em centavos
  paymentNames?: string       // método(s) de pagamento, já vem no resumo
  sellerNames?: string[]      // vem no resumo (útil pra marketplace)
  items?: OrderItem[]         // preenchido só após enrichWithItems()
  clientProfileData?: {       // pode vir parcial no resumo dependendo da conta
    email?: string
    document?: string
  }
  clientName?: string
  clientEmail?: string
}

/** Item de um pedido, disponível apenas via Get Order. */
export interface OrderItem {
  id: string                  // skuId
  productId: string           // agrupe relatórios de produto por AQUI, não por skuId
  name: string
  quantity: number
  price: number               // preço pago por unidade, EM CENTAVOS
  listPrice?: number          // preço "de", em centavos (pra calcular desconto)
  sellingPrice?: number       // preço "por", em centavos
}

export interface Paging {
  total: number
  pages: number
  currentPage: number
  perPage: number
}

export interface ListOrdersResponse {
  list: OrderSummary[]
  paging: Paging
}

/**
 * Presets de status. "todos os status" é o universo; bruto e líquido são
 * recortes recomendados. `custom` deixa o usuário escolher a dedo.
 *
 * IMPORTANTE: confirme os nomes exatos dos status no SEU ambiente — o workflow
 * pode ter status customizados. Os abaixo são os padrão da VTEX.
 */
export const STATUS_PRESETS = {
  // Nunca chegaram a pagar de fato — normalmente ficam de fora de "vendas".
  NAO_PAGOS: ['window-to-change-payment', 'payment-pending', 'incomplete'],
  CANCELADOS: ['canceled'],
} as const

export type StatusMode = 'bruto' | 'liquido' | 'todos' | 'custom'

export interface FetchOptions {
  /**
   * bruto   = tudo que teve pagamento aprovado (inclui cancelados pós-pagamento)
   * liquido = bruto menos cancelados
   * todos   = todos os status, sem filtro
   * custom  = usa `customStatuses`
   */
  statusMode?: StatusMode
  customStatuses?: string[]
  /** Fuso pra truncar datas nos relatórios. Default Brasília. */
  timezone?: string
  /** Concorrência do enriquecimento por Get Order. Segure baixo (429). */
  enrichConcurrency?: number
}

const PER_PAGE = 100
const MAX_PAGES = 30
const MAX_PER_SLICE = PER_PAGE * MAX_PAGES // 3000

// ============================================================================
// Adaptador HTTP — troque pela implementação do seu builder node
// ============================================================================

/**
 * Faça este método usar o client autenticado do seu app. Em VTEX IO node,
 * o normal é injetar via ctx.clients. O appKey/appToken precisam do role
 * "OMS - View order" (ou Orders Full Access).
 */
export interface HttpClient {
  get<T>(path: string, params: Record<string, string | number>): Promise<T>
}

// ============================================================================
// Núcleo: busca paginada com fatiamento por data
// ============================================================================

/**
 * Puxa TODOS os pedidos de um intervalo, driblando o teto de 3.000.
 * Se o intervalo tem mais de 3.000 pedidos, parte a janela ao meio
 * recursivamente até cada pedaço caber, e concatena.
 */
export async function fetchOrdersInRange(
  http: HttpClient,
  startDate: Date,
  endDate: Date,
  options: FetchOptions = {}
): Promise<OrderSummary[]> {
  const statusFilter = buildStatusFilter(options)

  // Primeiro sonda o total do intervalo pedindo 1 item.
  const probe = await listOrders(http, startDate, endDate, 1, 1, statusFilter)
  const total = probe.paging.total

  if (total === 0) return []

  // Cabe? Pagina direto.
  if (total <= MAX_PER_SLICE) {
    return paginateSlice(http, startDate, endDate, statusFilter)
  }

  // Não cabe: parte ao meio no tempo e resolve cada metade.
  const mid = new Date((startDate.getTime() + endDate.getTime()) / 2)

  // Guarda contra intervalos degenerados (mesmo dia com >3000 pedidos):
  // se não dá mais pra dividir, pagina o que der e avisa no log.
  if (mid.getTime() <= startDate.getTime() || mid.getTime() >= endDate.getTime()) {
    console.warn(
      `[ordersDataLayer] Intervalo indivisível com ${total} pedidos (>3000). ` +
      `Retornando os primeiros ${MAX_PER_SLICE}. Considere granularidade menor.`
    )
    return paginateSlice(http, startDate, endDate, statusFilter)
  }

  const [left, right] = await Promise.all([
    fetchOrdersInRange(http, startDate, mid, options),
    fetchOrdersInRange(http, mid, endDate, options),
  ])
  return dedupeById([...left, ...right])
}

/** Pagina uma fatia que já se sabe caber em 3.000. */
async function paginateSlice(
  http: HttpClient,
  startDate: Date,
  endDate: Date,
  statusFilter: string | null
): Promise<OrderSummary[]> {
  const first = await listOrders(http, startDate, endDate, 1, PER_PAGE, statusFilter)
  const all = [...first.list]
  const pages = Math.min(first.paging.pages, MAX_PAGES)

  for (let page = 2; page <= pages; page++) {
    const res = await listOrders(http, startDate, endDate, page, PER_PAGE, statusFilter)
    all.push(...res.list)
  }
  return all
}

/** Uma chamada crua à List Orders. */
async function listOrders(
  http: HttpClient,
  startDate: Date,
  endDate: Date,
  page: number,
  perPage: number,
  statusFilter: string | null
): Promise<ListOrdersResponse> {
  const params: Record<string, string | number> = {
    page,
    per_page: perPage,
    orderBy: 'creationDate,asc',
    f_creationDate: `creationDate:[${startDate.toISOString()} TO ${endDate.toISOString()}]`,
  }
  if (statusFilter) params.f_status = statusFilter

  return http.get<ListOrdersResponse>('/api/oms/pvt/orders', params)
}

// ============================================================================
// Enriquecimento: itens de cada pedido (pros relatórios "caros")
// ============================================================================

/**
 * Preenche `items` de cada pedido via Get Order. Só chame pros relatórios que
 * precisam de item (top produtos, ABC, promoção). Em volume alto isso é pesado:
 * respeite o teto e a concorrência baixa pra não tomar 429.
 */
export async function enrichWithItems(
  http: HttpClient,
  orders: OrderSummary[],
  options: FetchOptions = {}
): Promise<OrderSummary[]> {
  const concurrency = options.enrichConcurrency ?? 4
  const out: OrderSummary[] = []

  for (let i = 0; i < orders.length; i += concurrency) {
    const batch = orders.slice(i, i + concurrency)
    const enriched = await Promise.all(
      batch.map(async (o) => {
        const full = await http.get<{ items: OrderItem[] }>(
          `/api/oms/pvt/orders/${o.orderId}`,
          {}
        )
        return { ...o, items: full.items }
      })
    )
    out.push(...enriched)
  }
  return out
}

// ============================================================================
// Helpers
// ============================================================================

/** Monta o valor de f_status conforme o preset. null = sem filtro (todos). */
function buildStatusFilter(options: FetchOptions): string | null {
  const mode = options.statusMode ?? 'liquido'

  if (mode === 'todos') return null

  if (mode === 'custom') {
    const s = options.customStatuses ?? []
    return s.length ? s.join(',') : null
  }

  // bruto/liquido: em vez de listar status "bons", é mais robusto puxar todos
  // e EXCLUIR os indesejados na agregação — o f_status positivo exige saber
  // todos os nomes válidos do workflow (que pode ser customizado). Aqui
  // retornamos null e o recorte fino fica em filterByStatusMode(), abaixo.
  return null
}

/**
 * Aplica o recorte bruto/líquido DEPOIS de buscar. Fazer por exclusão evita
 * depender da lista completa de status válidos, que varia por conta.
 */
export function filterByStatusMode(
  orders: OrderSummary[],
  options: FetchOptions = {}
): OrderSummary[] {
  const mode = options.statusMode ?? 'liquido'
  if (mode === 'todos') return orders

  if (mode === 'custom') {
    const allowed = new Set(options.customStatuses ?? [])
    return orders.filter((o) => allowed.has(o.status))
  }

  // bruto: remove os que nunca pagaram
  const naoPagos = new Set<string>(STATUS_PRESETS.NAO_PAGOS)
  let result = orders.filter((o) => !naoPagos.has(o.status))

  // liquido: remove também os cancelados
  if (mode === 'liquido') {
    const cancelados = new Set<string>(STATUS_PRESETS.CANCELADOS)
    result = result.filter((o) => !cancelados.has(o.status))
  }
  return result
}

/** Remove pedidos duplicados que podem surgir na junção de fatias. */
function dedupeById(orders: OrderSummary[]): OrderSummary[] {
  const seen = new Map<string, OrderSummary>()
  for (const o of orders) seen.set(o.orderId, o)
  return [...seen.values()]
}

/** Centavos -> reais. Use SEMPRE que for exibir ou somar dinheiro. */
export function toReais(cents: number): number {
  return cents / 100
}

/**
 * Trunca uma data UTC pro início do dia no fuso do relatório (default Brasília).
 * Sem isso, a venda das 22h vira "do dia seguinte" e as séries diárias mentem.
 * Retorna string 'YYYY-MM-DD' pronta pra agrupar.
 */
export function dayKeyInTz(isoUtc: string, timezone = 'America/Sao_Paulo'): string {
  const d = new Date(isoUtc)
  // en-CA dá formato YYYY-MM-DD direto
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}
