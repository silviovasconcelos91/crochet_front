import { analyze, type Analysis } from './core/analyze'
import { fold } from './core/text'
import { colorTokens } from './core/palette'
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

export function readNumber(text: string): string | null {
  const m = NUMBER.exec(fold(text).trim())
  if (!m) return null
  return m[2] ? `${m[1]}-${m[2]}` : m[1]
}

/** « couleur : rouge » n'est lu qu'en début de ligne, sans numéro : même sens entre crochets. */
export const withBrackets = (value: string): string =>
  value
    .normalize('NFC')
    .split('\n')
    .map((line) => {
      const [token] = colorTokens(line)
      return token && !token.bracketed ? `[${line.slice(token.from, token.to)}]` : line
    })
    .join('\n')

export interface Readable {
  text: string
  /** Pour chaque caractère de `text`, sa place dans les instructions. */
  at: number[]
}

/** Les instructions sur une seule ligne, sans les notes : elles n'ont rien à dessiner. */
export function readable(value: string): Readable {
  let text = ''
  let at: number[] = []
  let start = 0
  let isFirst = true
  for (const line of value.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('#')) {
      if (!isFirst) {
        text += ' '
        at.push(start - 1)
      }
      isFirst = false
      const from = start + line.length - line.trimStart().length
      text += trimmed
      for (let i = 0; i < trimmed.length; i++) at.push(from + i)
    }
    start += line.length + 1
  }
  const lead = text.length - text.trimStart().length
  text = text.trim()
  at = at.slice(lead, lead + text.length)
  return { text, at }
}

/** Ce que le moteur lit avant les instructions. */
export function linePrefix(number: string): string {
  const known = readNumber(number)
  return known ? `R${known} : ` : ''
}

/** Une ligne du moteur par rang : la ligne n + 1 est toujours le rang d'index n. */
function toLine({ number, value }: StepRow): string {
  const { text } = readable(withBrackets(value))
  return text ? linePrefix(number) + text : ''
}

/** Le texte d'une étape pour le moteur 3D. */
export const stepSource = (rows: StepRow[]): string => rows.map(toLine).join('\n')

export function analyzeStep(rows: StepRow[], options: ShapeOptions = DEFAULT_SHAPE): StepAnalysis {
  const analysis = analyze(stepSource(rows), options)
  const reports: RowReport[] = rows.map((_, i) => ({ total: analysis.counts.get(i + 1)?.total ?? null, messages: [] }))
  /** Le numéro ne se compare qu'à celui d'un rang juste avant, dessiné ou mal écrit, et numéroté. */
  const followsNumber = (i: number) =>
    i > 0 && readNumber(rows[i - 1].number) !== null &&
    (reports[i - 1].total !== null || analysis.diagnostics.some((d) => d.line === i && d.severity === 'error'))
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
