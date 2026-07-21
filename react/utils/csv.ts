/**
 * Export CSV client-side, pensado para Excel em português do Brasil:
 * separador `;`, decimais com vírgula e BOM UTF-8 para os acentos.
 */

export type CsvValue = string | number | null | undefined
export type CsvRow = Record<string, CsvValue>

const SEPARATOR = ';'
const LINE_BREAK = '\r\n'
const UTF8_BOM = '\u{FEFF}'

function serializeValue(value: CsvValue): string {
  if (value === null || value === undefined) {
    return ''
  }
  if (typeof value === 'number') {
    return String(value).replace('.', ',')
  }
  return value
}

function escapeField(field: string): string {
  if (
    field.indexOf(SEPARATOR) !== -1 ||
    field.indexOf('"') !== -1 ||
    field.indexOf('\n') !== -1 ||
    field.indexOf('\r') !== -1
  ) {
    return `"${field.replace(/"/g, '""')}"`
  }
  return field
}

/**
 * Converte um array de objetos em CSV. As chaves do primeiro objeto viram
 * o cabeçalho, então monte as linhas já com os rótulos desejados.
 */
export function toCsv(rows: CsvRow[]): string {
  if (rows.length === 0) {
    return ''
  }

  const headers = Object.keys(rows[0])
  const lines = [headers.map(escapeField).join(SEPARATOR)]

  for (const row of rows) {
    lines.push(
      headers
        .map((header) => escapeField(serializeValue(row[header])))
        .join(SEPARATOR)
    )
  }

  return lines.join(LINE_BREAK)
}

/** Gera o CSV e dispara o download no navegador via Blob. */
export function downloadCsv(filename: string, rows: CsvRow[]): void {
  const blob = new Blob([UTF8_BOM + toCsv(rows)], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
