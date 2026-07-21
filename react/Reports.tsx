import React, { useCallback, useState } from 'react'
import { FormattedMessage, defineMessages, useIntl } from 'react-intl'
import {
  Alert,
  Button,
  DatePicker,
  Dropdown,
  EmptyState,
  Layout,
  PageBlock,
  PageHeader,
  Spinner,
  Tab,
  Tabs,
} from 'vtex.styleguide'

import CustomersCard from './components/CustomersCard'
import ProductsTable from './components/ProductsTable'
import PromotionsCard from './components/PromotionsCard'
import SalesTable from './components/SalesTable'
import {
  Grain,
  LimitExceededResponse,
  NewVsReturningResponse,
  PeriodFilter,
  PromotionsResponse,
  SalesByPeriodResponse,
  StatusMode,
  TopProductsResponse,
  endOfDayIso,
  fetchNewVsReturning,
  fetchPromotions,
  fetchSalesByPeriod,
  fetchTopProducts,
  isLimitExceeded,
  startOfDayIso,
} from './utils/api'
import { CsvRow, downloadCsv } from './utils/csv'

type TabId = 'sales' | 'customers' | 'products' | 'promotions'

const messages = defineMessages({
  title: { id: 'admin/sales-reports.title' },
  subtitle: { id: 'admin/sales-reports.subtitle' },
  tabSales: { id: 'admin/sales-reports.tab.sales' },
  tabCustomers: { id: 'admin/sales-reports.tab.customers' },
  tabProducts: { id: 'admin/sales-reports.tab.products' },
  tabPromotions: { id: 'admin/sales-reports.tab.promotions' },
  filterPeriod: { id: 'admin/sales-reports.filter.period' },
  filterStatusMode: { id: 'admin/sales-reports.filter.status-mode' },
  statusModeBruto: { id: 'admin/sales-reports.filter.status-mode.bruto' },
  statusModeLiquido: { id: 'admin/sales-reports.filter.status-mode.liquido' },
  statusModeTodos: { id: 'admin/sales-reports.filter.status-mode.todos' },
  filterGrain: { id: 'admin/sales-reports.filter.grain' },
  grainDay: { id: 'admin/sales-reports.filter.grain.day' },
  grainWeek: { id: 'admin/sales-reports.filter.grain.week' },
  grainMonth: { id: 'admin/sales-reports.filter.grain.month' },
  generate: { id: 'admin/sales-reports.action.generate' },
  exportCsv: { id: 'admin/sales-reports.action.export-csv' },
  empty: { id: 'admin/sales-reports.empty' },
  loading: { id: 'admin/sales-reports.loading' },
  error: { id: 'admin/sales-reports.error' },
})

const CSV_FILENAMES: Record<TabId, string> = {
  sales: 'vendas-por-periodo',
  customers: 'novos-vs-recorrentes',
  products: 'top-produtos',
  promotions: 'promocoes',
}

function daysAgo(days: number): Date {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d
}

function localDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`
}

function salesToCsv(data: SalesByPeriodResponse): CsvRow[] {
  return data.linhas.map((row) => ({
    'Período': row.bucket,
    'Faturamento (R$)': row.faturamento,
    'Pedidos': row.pedidos,
    'Ticket médio (R$)': row.ticketMedio,
  }))
}

function customersToCsv(data: NewVsReturningResponse): CsvRow[] {
  return [
    {
      'Novos clientes': data.novos,
      'Clientes recorrentes': data.recorrentes,
      'Taxa de recompra (%)': data.taxaRecompra,
    },
  ]
}

function productsToCsv(data: TopProductsResponse): CsvRow[] {
  return data.produtos.map((product) => ({
    'Produto': product.nome,
    'ID do produto': product.productId,
    'Classe': product.classe,
    'Receita (R$)': product.receita,
    'Quantidade': product.quantidade,
    'Pedidos': product.pedidos,
    '% acumulado': product.percentualAcumulado,
  }))
}

function promotionsToCsv(data: PromotionsResponse): CsvRow[] {
  return [
    {
      'Pedidos com desconto': data.pedidosComDesconto,
      'Receita bruta sem desconto (R$)': data.receitaBrutaSemDesconto,
      'Receita líquida (R$)': data.receitaLiquida,
      'Desconto total (R$)': data.descontoTotal,
      'Desconto médio (%)': data.percentualDescontoMedio,
      'Pedidos analisados': data.pedidosAnalisados,
    },
  ]
}

const Reports: React.FC = () => {
  const intl = useIntl()

  const [activeTab, setActiveTab] = useState<TabId>('sales')
  const [from, setFrom] = useState<Date>(() => daysAgo(30))
  const [to, setTo] = useState<Date>(() => new Date())
  const [statusMode, setStatusMode] = useState<StatusMode>('liquido')
  const [grain, setGrain] = useState<Grain>('day')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [sales, setSales] = useState<SalesByPeriodResponse | null>(null)
  const [customers, setCustomers] = useState<NewVsReturningResponse | null>(
    null
  )
  const [products, setProducts] = useState<
    TopProductsResponse | LimitExceededResponse | null
  >(null)
  const [promotions, setPromotions] = useState<
    PromotionsResponse | LimitExceededResponse | null
  >(null)

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab)
    setError(null)
  }

  const handleGenerate = useCallback(async () => {
    const filter: PeriodFilter = {
      from: startOfDayIso(from),
      to: endOfDayIso(to),
      statusMode,
    }

    setLoading(true)
    setError(null)

    try {
      if (activeTab === 'sales') {
        setSales(await fetchSalesByPeriod(filter, grain))
      } else if (activeTab === 'customers') {
        setCustomers(await fetchNewVsReturning(filter))
      } else if (activeTab === 'products') {
        setProducts(await fetchTopProducts(filter))
      } else {
        setPromotions(await fetchPromotions(filter))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [activeTab, from, to, statusMode, grain])

  const getCsvRows = (): CsvRow[] | null => {
    if (activeTab === 'sales') {
      return sales && sales.linhas.length > 0 ? salesToCsv(sales) : null
    }
    if (activeTab === 'customers') {
      return customers ? customersToCsv(customers) : null
    }
    if (activeTab === 'products') {
      return products && !isLimitExceeded(products) && products.produtos.length > 0
        ? productsToCsv(products)
        : null
    }
    return promotions && !isLimitExceeded(promotions)
      ? promotionsToCsv(promotions)
      : null
  }

  const csvRows = getCsvRows()

  const handleExportCsv = () => {
    if (!csvRows) {
      return
    }
    const filename = `${CSV_FILENAMES[activeTab]}_${localDateKey(
      from
    )}_${localDateKey(to)}.csv`
    downloadCsv(filename, csvRows)
  }

  const statusModeOptions = [
    { value: 'bruto', label: intl.formatMessage(messages.statusModeBruto) },
    { value: 'liquido', label: intl.formatMessage(messages.statusModeLiquido) },
    { value: 'todos', label: intl.formatMessage(messages.statusModeTodos) },
  ]

  const grainOptions = [
    { value: 'day', label: intl.formatMessage(messages.grainDay) },
    { value: 'week', label: intl.formatMessage(messages.grainWeek) },
    { value: 'month', label: intl.formatMessage(messages.grainMonth) },
  ]

  const renderLoading = () => (
    <div className="flex flex-column items-center justify-center pv8">
      <Spinner />
      <span className="c-muted-1 mt4">
        <FormattedMessage {...messages.loading} />
      </span>
    </div>
  )

  const renderError = () => (
    <Alert type="error">
      <FormattedMessage {...messages.error} />
      {error ? ` (${error})` : null}
    </Alert>
  )

  const renderEmpty = () => (
    <EmptyState title={<FormattedMessage {...messages.empty} />} />
  )

  const renderLimitExceeded = (data: LimitExceededResponse) => (
    <Alert type="warning">{data.mensagem}</Alert>
  )

  const renderActiveReport = () => {
    if (loading) {
      return renderLoading()
    }
    if (error) {
      return renderError()
    }

    if (activeTab === 'sales') {
      if (!sales || sales.totalPedidos === 0) {
        return renderEmpty()
      }
      return <SalesTable data={sales} />
    }

    if (activeTab === 'customers') {
      if (!customers || customers.novos + customers.recorrentes === 0) {
        return renderEmpty()
      }
      return <CustomersCard data={customers} />
    }

    if (activeTab === 'products') {
      if (!products) {
        return renderEmpty()
      }
      if (isLimitExceeded(products)) {
        return renderLimitExceeded(products)
      }
      if (products.produtos.length === 0) {
        return renderEmpty()
      }
      return <ProductsTable data={products} />
    }

    if (!promotions) {
      return renderEmpty()
    }
    if (isLimitExceeded(promotions)) {
      return renderLimitExceeded(promotions)
    }
    if (promotions.pedidosAnalisados === 0) {
      return renderEmpty()
    }
    return <PromotionsCard data={promotions} />
  }

  const renderFilters = () => (
    <div className="flex flex-wrap items-end mb5">
      <div className="mr4 mb4">
        <DatePicker
          label={intl.formatMessage(messages.filterPeriod)}
          value={from}
          maxDate={to}
          onChange={(date: Date) => setFrom(date)}
          locale={intl.locale}
          size="small"
        />
      </div>
      <div className="mr4 mb4">
        <DatePicker
          value={to}
          minDate={from}
          maxDate={new Date()}
          onChange={(date: Date) => setTo(date)}
          locale={intl.locale}
          size="small"
        />
      </div>
      <div className="mr4 mb4">
        <Dropdown
          label={intl.formatMessage(messages.filterStatusMode)}
          options={statusModeOptions}
          value={statusMode}
          onChange={(_: unknown, value: StatusMode) => setStatusMode(value)}
          size="small"
        />
      </div>
      {activeTab === 'sales' && (
        <div className="mr4 mb4">
          <Dropdown
            label={intl.formatMessage(messages.filterGrain)}
            options={grainOptions}
            value={grain}
            onChange={(_: unknown, value: Grain) => setGrain(value)}
            size="small"
          />
        </div>
      )}
      <div className="mr4 mb4">
        <Button
          variation="primary"
          size="small"
          isLoading={loading}
          onClick={handleGenerate}
        >
          <FormattedMessage {...messages.generate} />
        </Button>
      </div>
      <div className="mb4">
        <Button
          variation="secondary"
          size="small"
          disabled={!csvRows}
          onClick={handleExportCsv}
        >
          <FormattedMessage {...messages.exportCsv} />
        </Button>
      </div>
    </div>
  )

  return (
    <Layout
      fullWidth
      pageHeader={
        <PageHeader
          title={intl.formatMessage(messages.title)}
          subtitle={intl.formatMessage(messages.subtitle)}
        />
      }
    >
      <PageBlock variation="full">
        {renderFilters()}

        <Tabs fullWidth>
          <Tab
            label={intl.formatMessage(messages.tabSales)}
            active={activeTab === 'sales'}
            onClick={() => handleTabChange('sales')}
          >
            <div className="mt5">{renderActiveReport()}</div>
          </Tab>
          <Tab
            label={intl.formatMessage(messages.tabCustomers)}
            active={activeTab === 'customers'}
            onClick={() => handleTabChange('customers')}
          >
            <div className="mt5">{renderActiveReport()}</div>
          </Tab>
          <Tab
            label={intl.formatMessage(messages.tabProducts)}
            active={activeTab === 'products'}
            onClick={() => handleTabChange('products')}
          >
            <div className="mt5">{renderActiveReport()}</div>
          </Tab>
          <Tab
            label={intl.formatMessage(messages.tabPromotions)}
            active={activeTab === 'promotions'}
            onClick={() => handleTabChange('promotions')}
          >
            <div className="mt5">{renderActiveReport()}</div>
          </Tab>
        </Tabs>
      </PageBlock>
    </Layout>
  )
}

export default Reports
