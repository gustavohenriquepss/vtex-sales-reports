import React from 'react'
import { Alert } from 'vtex.styleguide'

import { NewVsReturningResponse } from '../utils/api'
import { formatInt, formatPercent } from '../utils/format'
import StatCard from './StatCard'

interface Props {
  data: NewVsReturningResponse
}

/**
 * Novos vs. recorrentes. O `aviso` vem do backend (janela de ~24 meses da
 * API de pedidos) e é sempre exibido, para o lojista saber o limite do dado.
 */
const CustomersCard: React.FC<Props> = ({ data }) => (
  <div>
    <div className="mb5">
      <Alert type="warning">{data.aviso}</Alert>
    </div>

    <div className="flex flex-wrap">
      <StatCard label="Novos clientes" value={formatInt(data.novos)} />
      <StatCard
        label="Clientes recorrentes"
        value={formatInt(data.recorrentes)}
      />
      <StatCard
        label="Taxa de recompra"
        value={formatPercent(data.taxaRecompra)}
      />
    </div>
  </div>
)

export default CustomersCard
