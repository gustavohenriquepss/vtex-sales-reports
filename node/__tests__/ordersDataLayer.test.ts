/**
 * Testes do ordersDataLayer — lógica pura + fakes de HttpClient.
 * Runner: nativo do Node (`node:test` + `node:assert`), sem dependências.
 * Todos os dados são sintéticos (emails @example.com, ids fictícios).
 */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  type HttpClient,
  type ListOrdersResponse,
  type OrderItem,
  type OrderSummary,
  dayKeyInTz,
  enrichWithItems,
  fetchOrdersInRange,
  filterByStatusMode,
  toReais,
} from '../ordersDataLayer'

// ============================================================================
// Helpers de fixture
// ============================================================================

function makeOrder(partial: Partial<OrderSummary> & { orderId: string }): OrderSummary {
  return {
    creationDate: '2026-01-10T12:00:00.000Z',
    status: 'invoiced',
    value: 10000,
    ...partial,
  }
}

/** Gera `count` pedidos com creationDate distribuídas uniformemente no intervalo. */
function makeDataset(count: number, start: Date, end: Date): OrderSummary[] {
  const span = end.getTime() - start.getTime()
  const orders: OrderSummary[] = []
  for (let i = 0; i < count; i++) {
    // distribui estritamente DENTRO do intervalo (evita colar nas bordas)
    const t = start.getTime() + Math.floor((span * (i + 1)) / (count + 1))
    orders.push(
      makeOrder({
        orderId: `ord-${String(i).padStart(5, '0')}`,
        creationDate: new Date(t).toISOString(),
      })
    )
  }
  return orders
}

const MAX_PAGES = 30 // teto real da List Orders

/**
 * Fake da List Orders: responde a GET /api/oms/pvt/orders respeitando
 * page/per_page/f_creationDate e o teto de 30 páginas — igual à API real:
 * se paging.total > 30*per_page, só as 30 primeiras páginas do filtro existem.
 */
class FakeListOrdersClient implements HttpClient {
  public calls: Array<{ path: string; params: Record<string, string | number> }> = []
  private dataset: OrderSummary[]

  constructor(dataset: OrderSummary[]) {
    // a API devolve ordenado por creationDate quando pedimos orderBy asc
    this.dataset = [...dataset].sort((a, b) =>
      a.creationDate.localeCompare(b.creationDate)
    )
  }

  async get<T>(path: string, params: Record<string, string | number>): Promise<T> {
    this.calls.push({ path, params })
    if (path !== '/api/oms/pvt/orders') {
      throw new Error(`FakeListOrdersClient: path inesperado ${path}`)
    }

    const page = Number(params.page)
    const perPage = Number(params.per_page)

    // f_creationDate: `creationDate:[START TO END]`
    const filter = String(params.f_creationDate ?? '')
    const m = filter.match(/^creationDate:\[(.+) TO (.+)\]$/)
    if (!m) throw new Error(`FakeListOrdersClient: filtro inválido "${filter}"`)
    const start = new Date(m[1]).getTime()
    const end = new Date(m[2]).getTime()

    // range Lucene é inclusivo nas duas pontas
    const filtered = this.dataset.filter((o) => {
      const t = new Date(o.creationDate).getTime()
      return t >= start && t <= end
    })

    const total = filtered.length
    const pages = Math.ceil(total / perPage)

    // Teto da API real: páginas além da 30ª não existem pra este filtro.
    const list =
      page > MAX_PAGES ? [] : filtered.slice((page - 1) * perPage, page * perPage)

    const body: ListOrdersResponse = {
      list,
      paging: { total, pages, currentPage: page, perPage },
    }
    return body as unknown as T
  }
}

// ============================================================================
// toReais
// ============================================================================

describe('toReais', () => {
  test('converte centavos pra reais: 14990 -> 149.9 (bug nº 1 do domínio)', () => {
    assert.equal(toReais(14990), 149.9)
  })

  test('casos de borda: 0, 1 centavo e valores redondos', () => {
    assert.equal(toReais(0), 0)
    assert.equal(toReais(1), 0.01)
    assert.equal(toReais(10000), 100)
  })
})

// ============================================================================
// dayKeyInTz — o teste do fuso
// ============================================================================

describe('dayKeyInTz', () => {
  test('venda às 23h30 UTC do dia 15 cai no dia 15 em America/Sao_Paulo (20h30 local)', () => {
    assert.equal(dayKeyInTz('2026-01-15T23:30:00Z'), '2026-01-15')
  })

  test('venda à 01h UTC do dia 16 cai no dia 15 local (22h em BRT, UTC-3)', () => {
    assert.equal(dayKeyInTz('2026-01-16T01:00:00Z'), '2026-01-15')
  })

  test('venda às 03h UTC do dia 16 já é dia 16 local (00h BRT)', () => {
    assert.equal(dayKeyInTz('2026-01-16T03:00:00Z'), '2026-01-16')
  })

  test('respeita o timezone passado explicitamente', () => {
    // 01h UTC ainda é dia 15 em SP, mas já é dia 16 em UTC
    assert.equal(dayKeyInTz('2026-01-16T01:00:00Z', 'UTC'), '2026-01-16')
  })
})

// ============================================================================
// filterByStatusMode
// ============================================================================

describe('filterByStatusMode', () => {
  const mix: OrderSummary[] = [
    makeOrder({ orderId: 'a', status: 'invoiced' }),
    makeOrder({ orderId: 'b', status: 'canceled' }),
    makeOrder({ orderId: 'c', status: 'payment-pending' }),
    makeOrder({ orderId: 'd', status: 'custom-status-xyz' }),
  ]

  const ids = (orders: OrderSummary[]) => orders.map((o) => o.orderId).sort()

  test('liquido remove canceled E payment-pending mas MANTÉM status customizado desconhecido', () => {
    const out = filterByStatusMode(mix, { statusMode: 'liquido' })
    assert.deepEqual(ids(out), ['a', 'd'])
  })

  test('liquido é o default quando statusMode não é informado', () => {
    assert.deepEqual(ids(filterByStatusMode(mix)), ['a', 'd'])
  })

  test('bruto mantém canceled mas remove payment-pending', () => {
    const out = filterByStatusMode(mix, { statusMode: 'bruto' })
    assert.deepEqual(ids(out), ['a', 'b', 'd'])
  })

  test('todos mantém tudo', () => {
    const out = filterByStatusMode(mix, { statusMode: 'todos' })
    assert.deepEqual(ids(out), ['a', 'b', 'c', 'd'])
  })

  test("custom com ['invoiced'] mantém só invoiced", () => {
    const out = filterByStatusMode(mix, {
      statusMode: 'custom',
      customStatuses: ['invoiced'],
    })
    assert.deepEqual(ids(out), ['a'])
  })
})

// ============================================================================
// fetchOrdersInRange — paginação e fatiamento recursivo por data
// ============================================================================

describe('fetchOrdersInRange', () => {
  const start = new Date('2026-01-01T00:00:00.000Z')
  const end = new Date('2026-01-31T00:00:00.000Z')

  test('com <=3000 pedidos no intervalo, traz todos sem fatiar', async () => {
    const dataset = makeDataset(250, start, end)
    const http = new FakeListOrdersClient(dataset)

    const out = await fetchOrdersInRange(http, start, end, { statusMode: 'todos' })

    assert.equal(out.length, 250)
    assert.equal(new Set(out.map((o) => o.orderId)).size, 250)
    assert.deepEqual(
      out.map((o) => o.orderId).sort(),
      dataset.map((o) => o.orderId).sort()
    )
  })

  test('com >3000 pedidos (4500), o fatiamento recursivo recupera TODOS sem duplicatas', async () => {
    const dataset = makeDataset(4500, start, end)
    const http = new FakeListOrdersClient(dataset)

    const out = await fetchOrdersInRange(http, start, end, { statusMode: 'todos' })

    const gotIds = out.map((o) => o.orderId)
    // sem duplicatas
    assert.equal(new Set(gotIds).size, gotIds.length)
    // todos os 4500 recuperados, apesar do teto de 30 páginas por filtro
    assert.deepEqual(gotIds.sort(), dataset.map((o) => o.orderId).sort())
  })

  test('nenhuma chamada individual pede página além da 30ª', async () => {
    const dataset = makeDataset(4500, start, end)
    const http = new FakeListOrdersClient(dataset)

    await fetchOrdersInRange(http, start, end, { statusMode: 'todos' })

    for (const call of http.calls) {
      assert.ok(
        Number(call.params.page) <= MAX_PAGES,
        `pediu página ${call.params.page} (> ${MAX_PAGES})`
      )
    }
  })

  test('intervalo com 0 pedidos retorna []', async () => {
    const http = new FakeListOrdersClient([])
    const out = await fetchOrdersInRange(http, start, end, { statusMode: 'todos' })
    assert.deepEqual(out, [])
  })
})

// ============================================================================
// enrichWithItems — itens preenchidos e concorrência respeitada
// ============================================================================

/** Fake do Get Order que conta chamadas em voo pra medir concorrência real. */
class FakeGetOrderClient implements HttpClient {
  public inFlight = 0
  public maxInFlight = 0
  public callCount = 0
  private itemsByOrderId: Map<string, OrderItem[]>

  constructor(itemsByOrderId: Map<string, OrderItem[]>) {
    this.itemsByOrderId = itemsByOrderId
  }

  async get<T>(path: string, _params: Record<string, string | number>): Promise<T> {
    const m = path.match(/^\/api\/oms\/pvt\/orders\/(.+)$/)
    if (!m) throw new Error(`FakeGetOrderClient: path inesperado ${path}`)
    const orderId = m[1]

    this.callCount++
    this.inFlight++
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight)

    // simula latência de rede pra deixar as chamadas do batch coexistirem
    await new Promise((resolve) => setTimeout(resolve, 5))

    this.inFlight--
    const items = this.itemsByOrderId.get(orderId)
    if (!items) throw new Error(`FakeGetOrderClient: pedido desconhecido ${orderId}`)
    return { items } as unknown as T
  }
}

describe('enrichWithItems', () => {
  function setup(orderCount: number) {
    const orders: OrderSummary[] = []
    const itemsByOrderId = new Map<string, OrderItem[]>()
    for (let i = 0; i < orderCount; i++) {
      const orderId = `ord-${i}`
      orders.push(makeOrder({ orderId }))
      itemsByOrderId.set(orderId, [
        {
          id: `sku-${i}`,
          productId: `prod-${i % 3}`,
          name: `Produto ${i % 3}`,
          quantity: 1,
          price: 9990,
        },
      ])
    }
    return { orders, http: new FakeGetOrderClient(itemsByOrderId) }
  }

  test('preenche items de todos os pedidos com os itens do respectivo orderId', async () => {
    const { orders, http } = setup(10)

    const out = await enrichWithItems(http, orders, { enrichConcurrency: 3 })

    assert.equal(out.length, 10)
    for (const o of out) {
      assert.ok(o.items !== undefined)
      assert.equal(o.items!.length, 1)
      assert.equal(o.items![0].id, `sku-${o.orderId.replace('ord-', '')}`)
    }
    assert.equal(http.callCount, 10)
  })

  test('nunca excede a concorrência configurada', async () => {
    const { orders, http } = setup(13)

    await enrichWithItems(http, orders, { enrichConcurrency: 3 })

    assert.ok(http.maxInFlight <= 3, `maxInFlight foi ${http.maxInFlight}`)
    // sanidade: o batching de fato paraleliza (não é serial)
    assert.ok(http.maxInFlight > 1, 'esperava paralelismo, rodou serial')
  })

  test('usa concorrência default (4) quando não configurada', async () => {
    const { orders, http } = setup(9)

    await enrichWithItems(http, orders)

    assert.ok(http.maxInFlight <= 4, `maxInFlight foi ${http.maxInFlight}`)
  })

  test('não muta os pedidos de entrada', async () => {
    const { orders, http } = setup(2)

    await enrichWithItems(http, orders, { enrichConcurrency: 2 })

    for (const o of orders) assert.equal(o.items, undefined)
  })
})
