import { MAX_STITCHES, MAX_STITCHES_PER_ROUND } from './limits'
import type { CountedRound, CountResult, Diagnostic, Node, ParseResult, Stitch } from './types'

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

/** Stitches of the round below used by one pass over these nodes. */
export function consumption(nodes: Node[]): number {
  let total = 0
  for (const n of nodes) {
    if (n.kind === 'stitch') total += n.count * (n.mode === 'dim' ? 2 : 1)
    else if (n.kind === 'repeat') total += n.times * consumption(n.body)
  }
  return total
}

class RoundTooBig extends Error {}

/** Unrolls one round into its stitches. */
export class RoundBuilder {
  stitches: Stitch[] = []
  consumed = 0

  color: string | null
  private readonly available: number

  constructor(available: number, color: string | null) {
    this.available = available
    this.color = color
  }

  run(nodes: Node[]) {
    for (const node of nodes) {
      if (node.kind === 'color') this.color = node.color
      else if (node.kind === 'repeat') this.repeat(node.body, node.times)
      else if (node.kind === 'all') {
        const step = consumption(node.body)
        if (step > 0) this.repeat(node.body, Math.floor(Math.max(0, this.available - this.consumed) / step))
      } else if (node.kind === 'stitch') {
        for (let i = 0; i < node.count; i++) {
          this.consumed += node.mode === 'dim' ? 2 : 1
          this.push(node)
          if (node.mode === 'aug') this.push(node)
        }
      }
    }
  }

  private repeat(body: Node[], times: number) {
    for (let i = 0; i < times; i++) {
      const before = this.stitches.length
      this.run(body)
      // A pass that makes nothing never will: stop instead of spinning.
      if (this.stitches.length === before) return
    }
  }

  private push({ type, mode }: Node & { kind: 'stitch' }) {
    if (this.stitches.length >= MAX_STITCHES_PER_ROUND) throw new RoundTooBig()
    this.stitches.push({ type, mode, color: this.color })
  }
}

const hasRing = (nodes: Node[]): boolean =>
  nodes.some((n) => n.kind === 'ring' || ((n.kind === 'repeat' || n.kind === 'all') && hasRing(n.body)))

/** The round without its last « 1 mc », or null when it does not end that way. */
function withoutJoin(nodes: Node[]): Node[] | null {
  const last = nodes.at(-1)
  return nodes.length > 1 && last?.kind === 'stitch' && last.type === 'mc' && last.count === 1 ? nodes.slice(0, -1) : null
}

export function count(parsed: ParseResult): CountResult {
  const rounds: CountedRound[] = []
  const diagnostics: Diagnostic[] = []
  let available = 0
  let color: string | null = null
  let total = 0
  let expectedNumber = 1
  /** False after an unreadable round: the real count below is unknown. */
  let reliable = true

  for (const round of parsed.rounds) {
    const { line, from, to } = round
    const seen = new Set<string>()
    const report = (message: string, severity: Diagnostic['severity'] = 'error') => {
      if (seen.has(message)) return
      seen.add(message)
      diagnostics.push({ line, from, to, severity, message })
    }

    if (round.first !== expectedNumber) {
      report(`Rang ${expectedNumber} attendu, rang ${round.first} trouvé.`, 'warning')
    }
    expectedNumber = round.last + 1
    if (round.unreadable) {
      reliable = false
      continue
    }
    if (rounds.length && hasRing(round.nodes)) {
      report('Le cercle magique va seulement au premier rang.')
    }

    for (let number = round.first; number <= round.last; number++) {
      const isStart = rounds.length === 0
      let builder: RoundBuilder = new RoundBuilder(available, color)
      let hasError = false
      const fail = (message: string) => {
        hasError = true
        report(message)
      }

      try {
        builder.run(round.nodes)
        // Many patterns end each round with a slip stitch that only joins it: it is not part of the count.
        const joined = withoutJoin(round.nodes)
        const isJoin =
          isStart || !reliable
            ? round.declared === null ? isStart : round.declared === builder.stitches.length - 1
            : builder.consumed === available + 1
        if (joined && isJoin) {
          builder = new RoundBuilder(available, color)
          builder.run(joined)
        }
      } catch (e) {
        if (!(e instanceof RoundTooBig)) throw e
        fail(`Trop de mailles dans ce rang (maximum ${MAX_STITCHES_PER_ROUND}).`)
      }
      const { stitches, consumed } = builder
      if (total + stitches.length > MAX_STITCHES) {
        report(`Ouvrage trop grand : le dessin s’arrête à ${MAX_STITCHES} mailles.`)
        return { rounds, closed: false, diagnostics }
      }

      if (!hasError && !isStart && reliable && consumed !== available) {
        const detail = `(${plural(available, 'disponible')}, ${plural(consumed, 'utilisée')})`
        const gap = Math.abs(available - consumed)
        fail(
          consumed < available
            ? `Il reste ${plural(gap, 'maille')} non travaillée${gap > 1 ? 's' : ''} ${detail}.`
            : `Il manque ${plural(gap, 'maille')} ${detail}.`,
        )
      }
      if (!stitches.length) {
        fail('Ce rang ne contient aucune maille.')
        break
      }
      if (round.declared !== null && round.declared !== stitches.length) {
        fail(`Compte annoncé : ${round.declared}, compte calculé : ${stitches.length}.`)
      }

      rounds.push({ line, from, to, number, stitches, hasError })
      total += stitches.length
      available = stitches.length
      color = builder.color
      reliable = true
    }
  }

  return { rounds, closed: parsed.closed && rounds.length > 0, diagnostics }
}
