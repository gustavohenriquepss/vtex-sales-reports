import React from 'react'
import { Table } from 'vtex.styleguide'

import { SalesByPeriodResponse } from '../utils/api'
import { formatBRL, formatInt } from '../utils/format'
import StatCard from './StatCard'

interface Props {
  data: SalesByPeriodResponse
}

interface MoneyCell {
  cellData: number
}

const renderMoney = ({ cellData }: MoneyCell) => <span>{formatBRL(cellData)}</span>

const linesSchema = {
  properties: {
    bucket: { title: 'Período', width: 180 },
    faturamento: { title: 'Faturamento', cellRenderer: renderMoney },
    pedidos: { title: 'Pedidos', width: 120 },
    ticketMedio: { title: 'Ticket médio', cellRenderer: renderMoney },
  },
}

const paymentSchema = {
  properties: {
    metodo: { title: 'Meio de pagamento' },
    faturamento: { title: 'Faturamento', cellRenderer: renderMoney },
    pedidos: { title: 'Pedidos', width: 100 },
  },
}

const sellerSchema = {
  properties: {
    seller: { title: 'Seller' },
    faturamento: { title: 'Faturamento', cellRenderer: renderMoney },
    pedidos: { title: 'Pedidos', width: 100 },
  },
}

/** Relatório de vendas por período: totais, série temporal e quebras. */
const SalesTable: React.FC<Props> = ({ data }) => (
  <div>
    <div className="flex flex-wrap">
      <StatCard
        label="Faturamento total"
        value={formatBRL(data.totalFaturamento)}
      />
      <StatCard label="Pedidos" value={formatInt(data.totalPedidos)} />
      <StatCard label="Ticket médio" value={formatBRL(data.ticketMedioGeral)} />
    </div>

    <Table fullWidth density="low" items={data.linhas} schema={linesSchema} />

    <div className="flex flex-wrap mt6">
      <div className="w-100 w-50-ns pr0 pr4-ns mb6">
        <h4 className="t-heading-5 mt0 mb4">Por meio de pagamento</h4>
        <Table
          fullWidth
          density="low"
          items={data.porPagamento}
          schema={paymentSchema}
        />
      </div>
      <div className="w-100 w-50-ns mb6">
        <h4 className="t-heading-5 mt0 mb4">Por seller</h4>
        <Table
          fullWidth
          density="low"
          items={data.porSeller}
          schema={sellerSchema}
        />
      </div>
    </div>
  </div>
)

export default SalesTable
