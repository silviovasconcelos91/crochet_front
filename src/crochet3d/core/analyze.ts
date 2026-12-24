import { count } from './counter'
import { parse } from './parser'
import { buildShape, type ShapeOptions } from './shape'
import type { CountedRound, Diagnostic, Shape } from './types'

export interface LineCount {
  total: number
  hasError: boolean
}

export interface Analysis {
  rounds: CountedRound[]
  shape: Shape
  /** In reading order. */
  diagnostics: Diagnostic[]
  /** Stitch count at the end of each source line that draws something. */
  counts: Map<number, LineCount>
}

export function analyze(source: string, options: ShapeOptions): Analysis {
  const parsed = parse(source)
  const counted = count(parsed)
  const shape = buildShape(counted, options)
  const counts = new Map<number, LineCount>()
  for (const { line, stitches, hasError } of counted.rounds) {
    counts.set(line, { total: stitches.length, hasError: hasError || (counts.get(line)?.hasError ?? false) })
  }
  const diagnostics = [...parsed.diagnostics, ...counted.diagnostics, ...shape.diagnostics].sort(
    (a, b) => a.from - b.from,
  )
  return { rounds: counted.rounds, shape, diagnostics, counts }
}
