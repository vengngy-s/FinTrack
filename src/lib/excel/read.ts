import * as XLSX from 'xlsx'
import type { CellValue } from './cells'

export interface SheetData { name: string; rows: CellValue[][] }

export const ACCEPTED = '.xlsx,.xls,.csv'
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** Read every worksheet into a grid of raw cell values. Row index = Excel row − 1. */
export function parseWorkbook(data: ArrayBuffer, filename: string): SheetData[] {
  const isCsv = /\.csv$/i.test(filename)
  // CSV is read as plain text (raw) so "01/12/2026" is never guessed as US month-first by the parser.
  const wb = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
    : XLSX.read(data, { type: 'array', cellDates: false })
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name]
    if (!ws || !ws['!ref']) return { name, rows: [] }
    const start = XLSX.utils.decode_range(ws['!ref']).s
    const rows = XLSX.utils.sheet_to_json<CellValue[]>(ws, { header: 1, raw: true, defval: null, blankrows: true })
    const lead: CellValue[][] = Array.from({ length: start.r }, () => [])
    const pad: CellValue[] = Array.from({ length: start.c }, () => null)
    return { name, rows: [...lead, ...rows.map((r) => [...pad, ...r])] }
  })
}

export async function readSpreadsheetFile(file: File): Promise<SheetData[]> {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Only .xlsx, .xls and .csv files are supported.')
  if (file.size > MAX_FILE_BYTES) throw new Error('File is larger than 10 MB.')
  return parseWorkbook(await file.arrayBuffer(), file.name)
}
