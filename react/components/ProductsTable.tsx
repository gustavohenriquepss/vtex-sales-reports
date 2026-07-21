import React from 'react'
import { Table, Tag } from 'vtex.styleguide'

import { TopProductRow, TopProductsResponse } from '../utils/api'
import { formatBRL, formatInt, formatPercent } from '../utils/format'

interface Props {
  data: TopProductsResponse
}

interface Cell<T> {
  cellData: T
}

/** Cores por classe da curva ABC (A concentra a receita, C é a cauda). */
const CLASS_COLORS: Record<TopProductRow['classe'], string> = {
  A: '#79b03a',
  B: '#ffb100',
  C: '#979899',
}

const renderMoney = ({ cellData }: Cell<number>) => (
  <span>{formatBRL(cellData)}</span>
)

const renderClass = ({ cellData }: Cell<TopProductRow['classe']>) => (
  <Tag bgColor={CLASS_COLORS[cellData]} color="#ffffff">
    {cellData}
  </Tag>
)

const renderPercent = ({ cellData }: Cell<number>) => (
  <span>{formatPercent(cellData)}</span>
)

const schema = {
  properties: {
    nome: { title: 'Produto' },
    classe: { title: 'Classe', width: 90, cellRenderer: renderClass },
    receita: { title: 'Receita', cellRenderer: renderMoney },
    quantidade: { title: 'Quantidade', width: 110 },
    pedidos: { title: 'Pedidos', width: 100 },
    percentualAcumulado: {
      title: '% acumulado',
      width: 120,
      cellRenderer: renderPercent,
    },
  },
}

/** Top produtos com curva ABC, agrupados por produto (não por SKU). */
const ProductsTable: React.FC<Props> = ({ data }) => (
  <div>
    <Table fullWidth density="low" items={data.produtos} schema={schema} />
    <div className="f6 c-muted-1 mt4">
      Pedidos analisados no período: {formatInt(data.totalPedidos)}
    </div>
  </div>
)

export default ProductsTable
