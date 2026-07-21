/**
 * Cliente HTTP das rotas de relatório servidas pelo backend do app
 * (`/_v/sales-reports/*`). Todos os valores monetários já chegam em reais
 * (o backend converte de centavos) — aqui só transportamos e tipamos.
 */

export type StatusMode = 'bruto' | 'liquido' | 'todos'
export type Grain = 'day' | 'week' | 'month'

export interface SalesRow {
  bucket: string
  faturamento: number
  pedidos: number
  ticketMedio: number
}

export interface PaymentBreakdownRow {
  metodo: string
  faturamento: number
  pedidos: number
}

export interface SellerBreakdownRow {
  seller: string
  faturamento: number
  pedidos: number
}

export interface SalesByPeriodResponse {
  linhas: SalesRow[]
  totalFaturamento: number
  totalPedidos: number
  ticketMedioGeral: number
  porPagamento: PaymentBreakdownRow[]
  porSeller: SellerBreakdownRow[]
}

export interface NewVsReturningResponse {
  novos: number
  recorrentes: number
  taxaRecompra: number
  /** Aviso sobre a janela de ~24 meses da API de pedidos. Sempre exibido. */
  aviso: string
}

export interface TopProductRow {
  productId: string
  nome: string
  receita: number
  quantidade: number
  pedidos: number
  classe: 'A' | 'B' | 'C'
  percentualAcumulado: number
}

export interface TopProductsResponse {
  produtos: TopProductRow[]
  totalPedidos: number
}

export interface PromotionsResponse {
  pedidosComDesconto: number
  receitaBrutaSemDesconto: number
  receitaLiquida: number
  descontoTotal: number
  percentualDescontoMedio: number
  observacao: string
  pedidosAnalisados: number
}

/**
 * Resposta alternativa dos relatórios que dependem de detalhe por pedido
 * (top products e promoções) quando o período tem pedidos demais.
 */
export interface LimitExceededResponse {
  excedeuLimite: true
  totalPedidos: number
  limite: number
  mensagem: string
}

export function isLimitExceeded(
  data: TopProductsResponse | PromotionsResponse | LimitExceededResponse
): data is LimitExceededResponse {
  return (data as LimitExceededResponse).excedeuLimite === true
}

export interface PeriodFilter {
  from: string
  to: string
  statusMode: StatusMode
}

const BASE_PATH = '/_v/sales-reports'

async function getJson<T>(
  path: string,
  params: Record<string, string>
): Promise<T> {
  const query = new URLSearchParams(params).toString()
  let response: Response

  try {
    response = await fetch(`${BASE_PATH}/${path}?${query}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new Error('Falha de rede ao consultar o relatório.')
  }

  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try {
      const body = await response.json()
      if (body && typeof body.error === 'string') {
        message = body.error
      }
    } catch {
      // corpo não-JSON — mantém a mensagem com o status HTTP
    }
    throw new Error(message)
  }

  return response.json()
}

export function fetchSalesByPeriod(
  filter: PeriodFilter,
  grain: Grain
): Promise<SalesByPeriodResponse> {
  return getJson('sales-by-period', { ...filter, grain })
}

export function fetchNewVsReturning(
  filter: PeriodFilter
): Promise<NewVsReturningResponse> {
  return getJson('new-vs-returning', { ...filter })
}

export function fetchTopProducts(
  filter: PeriodFilter
): Promise<TopProductsResponse | LimitExceededResponse> {
  return getJson('top-products', { ...filter })
}

export function fetchPromotions(
  filter: PeriodFilter
): Promise<PromotionsResponse | LimitExceededResponse> {
  return getJson('promotions', { ...filter })
}

/** Início do dia (00:00:00.000) no fuso local, em ISO. */
export function startOfDayIso(date: Date): string {
  const d = new Date(date.getTime())
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

/** Fim do dia (23:59:59.999) no fuso local, em ISO. */
export function endOfDayIso(date: Date): string {
  const d = new Date(date.getTime())
  d.setHours(23, 59, 59, 999)
  return d.toISOString()
}
