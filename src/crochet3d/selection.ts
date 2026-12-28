import type { CountedRound } from './core/types'
import { wholeStitches } from './recolor'

export type Tool = 'stitch' | 'zone' | 'round'

export interface StitchPlace {
  /** Index du rang dans la forme. */
  round: number
  /** Place de la maille dans ce rang. */
  index: number
  /** Index de la première maille du rang dans la forme. */
  start: number
}

/** Retrouve une maille de la forme, où tous les rangs se suivent. */
export function stitchPlace(rounds: CountedRound[], stitch: number): StitchPlace {
  let start = 0
  let round = 0
  while (round < rounds.length - 1 && stitch >= start + rounds[round].stitches.length) start += rounds[round++].stitches.length
  return { round, index: stitch - start, start }
}

/** Milieu de la maille, en part de tour. */
const turn = (rounds: CountedRound[], { round, index }: StitchPlace) => (index + 0.5) / rounds[round].stitches.length

/** Écart entre deux places sur le tour, par le côté le plus court : entre -0,5 et 0,5. */
const shortest = (from: number, to: number) => {
  const d = (((to - from) % 1) + 1) % 1
  return d > 0.5 ? d - 1 : d
}

function zone(rounds: CountedRound[], a: StitchPlace, b: StitchPlace): number[] {
  const from = turn(rounds, a)
  const width = shortest(from, turn(rounds, b))
  const middle = from + width / 2
  // Jusqu'au bord des deux mailles choisies.
  const reach = Math.abs(width) / 2 + 0.5 / Math.max(rounds[a.round].stitches.length, rounds[b.round].stitches.length) - 1e-9
  const [first, last] = a.round < b.round ? [a, b] : [b, a]
  const out: number[] = []
  let start = first.start
  for (let round = first.round; round <= last.round; round++) {
    const n = rounds[round].stitches.length
    const inside = rounds[round].stitches.flatMap((_, i) => (Math.abs(shortest(middle, (i + 0.5) / n)) <= reach ? [start + i] : []))
    // Une zone plus étroite qu'une maille prend celle qu'elle traverse.
    out.push(...(inside.length ? inside : [start + Math.floor((((middle % 1) + 1) % 1) * n)]))
    start += n
  }
  return out
}

function wholeRounds(rounds: CountedRound[], a: StitchPlace, b: StitchPlace): number[] {
  const [first, last] = a.round < b.round ? [a, b] : [b, a]
  const end = last.start + rounds[last.round].stitches.length
  return Array.from({ length: end - first.start }, (_, i) => first.start + i)
}

/** Une augmentation se colore d'un bloc : l'autre maille suit. */
function withPairs(rounds: CountedRound[], picked: ReadonlySet<number>): Set<number> {
  const out = new Set<number>()
  let start = 0
  for (const { stitches } of rounds) {
    const offset = start
    wholeStitches(stitches, (i) => picked.has(offset + i)).forEach((isPicked, i) => isPicked && out.add(offset + i))
    start += stitches.length
  }
  return out
}

/** La sélection après un geste d'une maille à une autre, ou un simple toucher. */
export function gesture(rounds: CountedRound[], tool: Tool, selected: ReadonlySet<number>, from: number, to: number): Set<number> {
  const a = stitchPlace(rounds, from)
  const b = stitchPlace(rounds, to)
  const touched = withPairs(rounds, new Set(tool === 'zone' ? zone(rounds, a, b) : tool === 'round' ? wholeRounds(rounds, a, b) : [from]))
  const isToggle = tool === 'stitch' || (tool === 'round' && a.round === b.round)
  const next = new Set(selected)
  const removes = isToggle && [...touched].every((i) => selected.has(i))
  for (const i of touched) {
    if (removes) next.delete(i)
    else next.add(i)
  }
  return next
}
