import React from 'react'

interface Props {
  label: string
  value: string
}

/** Cartão simples de indicador (rótulo + valor) usado no topo dos relatórios. */
const StatCard: React.FC<Props> = ({ label, value }) => (
  <div className="flex-auto ba br2 b--muted-4 pa5 mr4 mb4">
    <div className="f6 c-muted-1">{label}</div>
    <div className="t-heading-3 c-on-base mt3">{value}</div>
  </div>
)

export default StatCard
