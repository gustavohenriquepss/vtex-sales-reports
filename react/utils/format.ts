/**
 * Formatação de exibição em pt-BR. Os valores chegam do backend já em
 * reais (float) — aqui é só apresentação.
 */

const currency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

const integer = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
})

const oneDecimal = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 1,
})

export function formatBRL(value: number): string {
  return currency.format(value)
}

export function formatInt(value: number): string {
  return integer.format(value)
}

/** Espera o valor já em pontos percentuais (ex.: 12.5 → "12,5%"). */
export function formatPercent(value: number): string {
  return `${oneDecimal.format(value)}%`
}
