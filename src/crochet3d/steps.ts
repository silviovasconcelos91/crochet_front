import { analyze, type Analysis } from './core/analyze'
import { fold } from './core/text'
import type { ShapeOptions } from './core/shape'
import type { Severity } from './core/types'

/** Un rang tel que l'API le connaît : deux textes libres. */
export interface StepRow {
  number: string
  value: string
}

export interface RowReport {
  /** Mailles à la fin du rang, ou null s'il ne dessine rien. */
  total: number | null
  messages: { severity: Severity; message: string }[]
}

export interface StepAnalysis {
  analysis: Analysis
  /** Un compte rendu par rang, dans le même ordre. */
  rows: RowReport[]
}

export const DEFAULT_COLOR = '#ee9db6'
export const DEFAULT_SHAPE: ShapeOptions = { stuffed: true, flattened: false, pinched: false }

/** « 3 », « 3-5 », « R3 », « Rang 3 à 5 » : les numéros que le moteur sait suivre. */
const NUMBER = /^(?:rangs?|tours?|rg|r|t)? *(\d+)(?: *(?:-|a|au) *(\d+))? *[:.)]?$/

function readNumber(text: string): string | null {
  const m = NUMBER.exec(fold(text).trim())
  if (!m) return null
  return m[2] ? `${m[1]}-${m[2]}` : m[1]
}

/** Une ligne du moteur par rang : la ligne n + 1 est toujours le rang d'index n. */
function toLine({ number, value }: StepRow): string {
  const text = value.normalize('NFC').split(/\s*\n\s*/).join(' ').trim()
  // Vide, ou une note : rien à numéroter.
  if (!text || text.startsWith('#')) return text
  const known = readNumber(number)
  return known ? `R${known} : ${text}` : text
}

/** Le texte d'une étape pour le moteur 3D. */
export const stepSource = (rows: StepRow[]): string => rows.map(toLine).join('\n')

export function analyzeStep(rows: StepRow[], options: ShapeOptions = DEFAULT_SHAPE): StepAnalysis {
  const analysis = analyze(stepSource(rows), options)
  const drawable = (i: number) => rows[i].value.trim() !== ''
  const followsNumber = (i: number) => {
    let previous = i - 1
    while (previous >= 0 && !drawable(previous)) previous--
    return previous >= 0 && readNumber(rows[previous].number) !== null
  }
  const reports: RowReport[] = rows.map((_, i) => ({ total: analysis.counts.get(i + 1)?.total ?? null, messages: [] }))
  for (const { line, severity, message } of analysis.diagnostics) {
    // Une étape peut commencer à n'importe quel rang, et un numéro libre ne se compare pas.
    if (/^Rang \d+ attendu/.test(message) && !followsNumber(line - 1)) continue
    reports[line - 1]?.messages.push({ severity, message })
  }
  return { analysis, rows: reports }
}

/** Index des rangs écrits que la 3D ne montre pas, faute de les comprendre. */
export const undrawnRows = ({ rows }: StepAnalysis): number[] =>
  rows.flatMap((r, i) => (r.total === null && r.messages.some((m) => m.severity === 'error') ? i : []))
