import React from 'react'

import { PromotionsResponse } from '../utils/api'
import { formatBRL, formatInt, formatPercent } from '../utils/format'
import StatCard from './StatCard'

interface Props {
  data: PromotionsResponse
}

/** Efetividade de promoções: quanto de desconto foi dado e sobre o quê. */
const PromotionsCard: React.FC<Props> = ({ data }) => (
  <div>
    <div className="flex flex-wrap">
      <StatCard
        label="Pedidos com desconto"
        value={formatInt(data.pedidosComDesconto)}
      />
      <StatCard
        label="Desconto total"
        value={formatBRL(data.descontoTotal)}
      />
      <StatCard
        label="Desconto médio"
        value={formatPercent(data.percentualDescontoMedio)}
      />
    </div>

    <div className="flex flex-wrap">
      <StatCard
        label="Receita bruta (sem desconto)"
        value={formatBRL(data.receitaBrutaSemDesconto)}
      />
      <StatCard
        label="Receita líquida"
        value={formatBRL(data.receitaLiquida)}
      />
    </div>

    <div className="f6 c-muted-1 mt4">
      Pedidos analisados no período: {formatInt(data.pedidosAnalisados)}
    </div>

    {data.observacao ? (
      <div className="f6 c-muted-1 mt2">{data.observacao}</div>
    ) : null}
  </div>
)

export default PromotionsCard
