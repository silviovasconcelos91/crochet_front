import { consumption, RoundBuilder } from './core/counter'
import { nameOf } from './core/palette'
import { parse } from './core/parser'
import type { CountedRound, Item, Node, Round, Stitch } from './core/types'
import { analyzeStep, linePrefix, readable, readNumber, stepSource, withBrackets, type StepRow } from './steps'

/** Que faire d'une ligne « 4-7 » dont les rangs ne seraient plus tous pareils. */
export type RangeChoice = 'all' | 'split'

export type RecolorResult =
  | { kind: 'done'; rows: StepRow[]; changed: number[] }
  /** Ces lignes décrivent plusieurs rangs qui ne seraient plus pareils : à la personne de choisir. */
  | { kind: 'ranges'; rows: number[]; canSplit: boolean }
  | { kind: 'refused'; row: number | null }

/** Un bout de rang d'une couleur, ou un motif de plusieurs couleurs répété. */
interface Piece {
  /** Couleur à avoir en cours avant ; null = peu importe. */
  entry: string | null
  exit: string | null
  body: string
  times: number
  /** Suite d'une même maille : deux suites voisines s'additionnent. */
  run?: { word: string; count: number }
  /** Texte d'origine, tant que rien ne l'a coupé. */
  written?: string
  /** Ce qui sépare de la pièce d'avant. */
  gap: string
  /** Peut se recoller à la pièce d'avant. */
  loose: boolean
}

class Refusal extends Error {}

interface Style {
  compact: boolean
  open: string
  close: string
}

function styleOf(text: string): Style {
  const round = /\((?! *\d+ *(?:m|ms|mailles?)? *\))/.test(text)
  return { compact: /\d(?:ms|db|br|mc|aug|dim)\b/i.test(text), open: round ? '(' : '[', close: round ? ')' : ']' }
}

const isUniform = (p: Piece) => p.entry !== null && p.entry === p.exit

/** Met ensemble les mailles d'une augmentation. */
export function wholeStitches(stitches: Pick<Stitch, 'mode'>[], picked: (i: number) => boolean): boolean[] {
  const out: boolean[] = []
  for (let i = 0; i < stitches.length; i++) {
    if (stitches[i].mode !== 'aug') out.push(picked(i))
    else {
      const both = picked(i) || picked(i + 1)
      out.push(both, both)
      i++
    }
  }
  return out
}

/** Écrit un rang dans les couleurs voulues, en ne réécrivant que ce qui est coupé. */
class Writer {
  private position = 0
  private consumed = 0
  private readonly wanted: string[]
  private readonly available: number
  private readonly style: Style

  constructor(wanted: string[], available: number, style: Style) {
    this.wanted = wanted
    this.available = available
    this.style = style
  }

  private piece(patch: Partial<Piece> & { body: string }): Piece {
    return { entry: null, exit: null, times: 1, gap: ', ', loose: true, ...patch }
  }

  private run(word: string, count: number, color: string): Piece {
    const { compact } = this.style
    // « 2 br ensemble » se répète, « 3 ms » se compte.
    const body = word.startsWith('2') ? (count > 1 ? `${word} x${count}` : word) : `${count}${compact ? '' : ' '}${word}`
    return this.piece({ entry: color, exit: color, body, run: { word, count } })
  }

  private write(nodes: Node[]): Piece[] {
    const out: Piece[] = []
    for (const node of nodes) {
      if (node.kind === 'stitch') out.push(...this.stitches(node))
      else if (node.kind === 'repeat') out.push(...this.loop(node.body, node.times))
      else if (node.kind === 'all') {
        const step = consumption(node.body)
        if (step > 0) out.push(...this.loop(node.body, Math.floor(Math.max(0, this.available - this.consumed) / step)))
      }
    }
    return out
  }

  private stitches({ type, mode, count }: Node & { kind: 'stitch' }): Piece[] {
    const word =
      mode === 'single' ? type
      : type === 'ms' ? mode
      : mode === 'aug' ? `2 ${type} dans la même maille`
      : `2 ${type} ensemble`
    const out: Piece[] = []
    for (let i = 0; i < count; i++) {
      const color = this.wanted[this.position]
      if (color === undefined) throw new Refusal()
      this.position += mode === 'aug' ? 2 : 1
      this.consumed += mode === 'dim' ? 2 : 1
      const last = out.at(-1)
      if (last?.entry === color) out[out.length - 1] = this.run(word, last.run!.count + 1, color)
      else out.push(this.run(word, 1, color))
    }
    return out
  }

  private loop(body: Node[], times: number): Piece[] {
    const groups: { key: string; pass: Piece[]; times: number }[] = []
    for (let i = 0; i < times; i++) {
      const before = this.position
      const pass = this.glue(this.write(body))
      if (this.position === before) break
      const key = JSON.stringify(pass)
      const last = groups.at(-1)
      if (last?.key === key) last.times++
      else groups.push({ key, pass, times: 1 })
    }
    return groups.flatMap(({ pass, times }) => {
      if (times === 1) return pass
      const colors = new Set(pass.flatMap((p) => [p.entry, p.exit]))
      const exit = pass.at(-1)!.exit
      const isPlain = colors.size === 1
      if (isPlain && pass.length === 1 && pass[0].run) {
        const { word, count } = pass[0].run
        return this.run(word, count * times, exit!)
      }
      // La couleur du début ne se redit dans le motif que s'il finit sur une autre.
      const entry = pass[0].entry
      const inner = this.render(pass, entry === exit ? entry : null).text
      return this.piece({ entry: entry === exit ? entry : null, exit, body: inner, times })
    })
  }

  private text(p: Piece): string {
    if (p.written !== undefined) return p.written
    return p.times === 1 ? p.body : `${this.style.open}${p.body}${this.style.close} x${p.times}`
  }

  /** Recolle ce qu'une ancienne couleur avait séparé : « 2 ms, 4 ms » redevient « 6 ms ». */
  private glue(pieces: Piece[]): Piece[] {
    const out: Piece[] = []
    const isAlike = (a: Piece, b: Piece) => isUniform(a) && isUniform(b) && a.entry === b.entry && !b.gap.includes('\n')
    const canJoin = (a: Piece, b: Piece) => b.loose && isAlike(a, b)
    const joined = (from: number, to = out.length) => {
      const part = out.slice(from, to)
      return part.every((p, i) => p.times === 1 && (i === 0 || isAlike(part[i - 1], p))) ? part.map((p) => p.body).join(', ') : null
    }
    for (const next of pieces) {
      let p = next
      const last = out.at(-1)
      if (last && canJoin(last, p)) {
        if (last.run && p.run && last.run.word === p.run.word) {
          p = { ...this.run(p.run.word, last.run.count + p.run.count, p.entry!), gap: last.gap, loose: last.loose }
          out.pop()
        } else if (last.times > 1 && p.times > 1 && last.body === p.body) {
          p = { ...last, times: last.times + p.times, written: undefined }
          out.pop()
        }
      }
      // « 1 ms, 1 aug, (1 ms, 1 aug) x5 » : le motif répété absorbe ses copies écrites avant…
      for (let i = out.length - 1; p.times > 1 && i >= 0 && canJoin(out[out.length - 1], p); i--) {
        if (joined(i) !== p.body) continue
        p = { ...p, times: p.times + 1, gap: out[i].gap, loose: out[i].loose, written: undefined }
        out.length = i
        i = out.length
      }
      out.push(p)
      // … ou après.
      for (let i = out.length - 2; i >= 0 && isAlike(out[i], out[i + 1]); i--) {
        if (out[i].times === 1) continue
        if (canJoin(out[i], out[i + 1]) && joined(i + 1) === out[i].body) {
          out[i] = { ...out[i], times: out[i].times + 1, written: undefined }
          out.length = i + 1
        }
        break
      }
    }
    return out
  }

  private render(pieces: Piece[], color: string | null): { text: string; color: string | null } {
    let text = ''
    pieces.forEach((p, i) => {
      if (i > 0) text += p.gap
      if (p.entry !== null && p.entry !== color) text += `[${nameOf(p.entry)}] `
      text += this.text(p)
      if (p.exit !== null) color = p.exit
    })
    return { text, color }
  }

  /** Une instruction : telle quelle si sa couleur ne change pas en son milieu, sinon découpée. */
  private item({ nodes }: Item, written: string, hasNote: boolean): Piece[] {
    const start = this.position
    const before = this.consumed
    const pieces = this.glue(this.write(nodes))
    const colors = this.wanted.slice(start, this.position)
    if (!colors.length) return [this.piece({ body: written, loose: false })]
    const entry = colors[0]
    if (colors.every((c) => c === entry) && !hasColor(nodes)) {
      if (pieces.length === 1) return [{ ...pieces[0], written, loose: false }]
      return [this.piece({ entry, exit: entry, body: written, loose: false })]
    }
    const asWritten = new RoundBuilder(this.available, entry)
    asWritten.consumed = before
    asWritten.run(nodes)
    if (asWritten.stitches.every((s, i) => s.color === colors[i])) {
      return [this.piece({ entry, exit: asWritten.color, body: written, loose: false })]
    }
    if (hasNote) throw new Refusal()
    return pieces
  }

  /** `text` est la ligne lue par le moteur, `raw` la même avec ses notes et ses retours à la ligne. */
  row(items: Item[], text: string, raw: string, color: string | null): string {
    const first = items[0].from
    const pieces: Piece[] = []
    let gap = ''
    let end = first
    let droppedColor = false
    let lastStitch = -1
    items.forEach((it, i) => {
      if (hasStitch(it.nodes)) lastStitch = i
    })
    // « cercle magique (6) » : ses mailles ne sont écrites nulle part.
    const bareRing = lastStitch < 0

    items.forEach((item, i) => {
      gap += raw.slice(end, item.from)
      end = item.to
      const written = raw.slice(item.from, item.to)
      const [only] = item.nodes
      if (item.nodes.length === 1 && only.kind === 'color') {
        if (i < lastStitch || bareRing) {
          droppedColor = true
          return
        }
        // Après la dernière maille : elle prépare le rang d'après.
        pieces.push(this.piece({ exit: only.color, body: written, gap, loose: false }))
        gap = ''
        return
      }
      let next: Piece[]
      if (bareRing && only?.kind === 'ring' && this.position === 0) {
        next = this.glue(this.stitches({ kind: 'stitch', type: 'ms', mode: 'single', count: this.wanted.length }))
        if (next.length === 1) next = [{ ...next[0], run: undefined, body: written, loose: false }]
        else next.push(this.piece({ body: `dans un ${/anneau/i.test(written) ? 'anneau' : 'cercle'} magique`, gap: ' ', loose: false }))
      } else {
        next = this.item(item, written, written !== text.slice(item.from, item.to) && written.includes('#'))
      }
      if (droppedColor) gap = gap.trim() || gap.includes('\n') ? gap.replace(/ {2,}/g, ' ').replace(/ ,/g, ',') : ', '
      if (next.length) next[0] = { ...next[0], gap, loose: next[0].loose || droppedColor }
      pieces.push(...next)
      gap = ''
      droppedColor = false
    })
    return raw.slice(0, first) + this.render(this.glue(pieces), color).text + raw.slice(end)
  }
}

const hasStitch = (nodes: Node[]): boolean =>
  nodes.some((n) => n.kind === 'stitch' || ((n.kind === 'repeat' || n.kind === 'all') && hasStitch(n.body)))
const hasColor = (nodes: Node[]): boolean =>
  nodes.some((n) => n.kind === 'color' || ((n.kind === 'repeat' || n.kind === 'all') && hasColor(n.body)))

const same = (a: string[], b: string[]) => a.length === b.length && a.every((c, i) => c === b[i])

/** Les couleurs que donne un rang tel qu'il est écrit, et celle qui reste en cours après. */
function read(round: Round, available: number, color: string, length: number): { colors: string[]; exit: string } {
  const builder = new RoundBuilder(available, color)
  builder.run(round.nodes)
  // Une dernière maille coulée peut ne servir qu'à fermer le rang.
  return { colors: builder.stitches.slice(0, length).map((s) => s.color!), exit: builder.color! }
}

const RANGE = /^(.*?)(\d+)(\D+)(\d+)(.*)$/s
const isRange = (number: string) => readNumber(number)?.includes('-') ?? false

/** Sépare « 4-7 » en lignes qui ne décrivent que des rangs pareils. */
function split(row: StepRow, sizes: number[]): StepRow[] {
  const [, before, start, , , after] = RANGE.exec(row.number)!
  const width = /[-‐-―−]/.test(row.number) ? RANGE.exec(row.number)![3] : '-'
  let from = Number(start)
  return sizes.map((size, i) => {
    const number = `${before}${from}${size > 1 ? `${width}${from + size - 1}` : ''}${after}`
    from += size
    const lines = row.value.split('\n')
    // Une note ne se répète pas.
    return { number, value: i === 0 ? row.value : lines.filter((l) => !l.trimStart().startsWith('#')).join('\n') }
  })
}

interface Line {
  /** Index de la ligne d'origine. */
  source: number
  row: StepRow
  rounds: { counted: CountedRound; wanted: string[]; available: number }[]
}

/**
 * Donne une couleur à des mailles (index dans la forme) en changeant le texte des rangs.
 * Le résultat est relu : mêmes mailles et couleurs voulues, ou rien ne change.
 */
export function recolor(
  rows: StepRow[],
  picked: ReadonlySet<number>,
  hex: string,
  baseColor: string,
  choice?: RangeChoice,
): RecolorResult {
  const base = baseColor.toLowerCase()
  const { analysis } = analyzeStep(rows)
  const lines: Line[] = rows.map((row, source) => ({ source, row, rounds: [] }))
  const pickedLines = new Set<number>()
  let start = 0
  let available = 0
  for (const counted of analysis.rounds) {
    const { stitches, line } = counted
    const offset = start
    const isPicked = wholeStitches(stitches, (i) => picked.has(offset + i))
    if (isPicked.includes(true)) pickedLines.add(line - 1)
    const wanted = stitches.map((s, i) => (isPicked[i] ? hex.toLowerCase() : (s.color ?? base)))
    lines[line - 1].rounds.push({ counted, wanted, available })
    start += stitches.length
    available = stitches.length
  }

  const uneven = [...pickedLines].filter((i) => lines[i].rounds.some((r) => !same(r.wanted, lines[i].rounds[0].wanted)))
  if (uneven.length && !choice) {
    return { kind: 'ranges', rows: uneven.sort((a, b) => a - b), canSplit: uneven.every((i) => isRange(rows[i].number)) }
  }

  const ready = lines.flatMap((line): Line[] => {
    if (!uneven.includes(line.source)) return [line]
    const { row, rounds, source } = line
    if (choice === 'all') {
      const everywhere = rounds.map((r) =>
        r.wanted.map((c, i) => (rounds.some((other) => other.wanted[i] !== (other.counted.stitches[i]?.color ?? base)) ? hex.toLowerCase() : c)),
      )
      return [{ source, row, rounds: rounds.map((r, i) => ({ ...r, wanted: everywhere[i] })) }]
    }
    const groups: Line['rounds'][] = []
    for (const r of rounds) {
      const group = groups.at(-1)
      if (group && same(group[0].wanted, r.wanted)) group.push(r)
      else groups.push([r])
    }
    if (!isRange(row.number)) return [line]
    return split(row, groups.map((g) => g.length)).map((part, i) => ({ source, row: part, rounds: groups[i] }))
  })

  let color = base
  const parsed = parse(stepSource(ready.map((l) => l.row)))
  const out: StepRow[] = []
  let failed: number | null = null
  for (const [i, { row, rounds, source }] of ready.entries()) {
    const round = parsed.rounds.find((r) => r.line === i + 1)
    out.push(row)
    if (!round || !rounds.length) continue
    // Une couleur seule sur une ligne d'avant.
    const [pending] = round.nodes
    if (pending?.kind === 'color' && round.items[0]?.nodes[0] !== pending) color = pending.color
    try {
      const passes = (r: Round, entry: string) => {
        let exit = entry
        const fits = rounds.every(({ wanted, available: below }) => {
          const seen = read(r, below, exit, wanted.length)
          exit = seen.exit
          return same(seen.colors, wanted)
        })
        return fits ? exit : null
      }
      let exit = passes(round, color)
      for (const entry of exit === null ? [color, null] : []) {
        const prefix = linePrefix(row.number)
        const raw = prefix + withBrackets(row.value)
        const text = prefix + readable(withBrackets(row.value))
        const { wanted, available: below } = rounds[0]
        const items = isJoin(round, below, wanted.length) ? closing(round.items) : round.items
        const value = new Writer(wanted, below, styleOf(text)).row(items, text, raw, entry).slice(prefix.length)
        const again = parse(stepSource([{ number: row.number, value }])).rounds[0]
        if (!again) continue
        exit = passes(again, color)
        if (exit === null) continue
        out[out.length - 1] = { number: row.number, value }
        break
      }
      if (exit === null) throw new Refusal()
      color = exit
    } catch (e) {
      if (!(e instanceof Refusal)) throw e
      failed ??= source
    }
  }
  if (failed !== null) return { kind: 'refused', row: failed }

  // Contrôle final sur l'étape entière, comme l'écran la lira.
  const after = analyzeStep(out).analysis
  const expected = ready.flatMap((l) => l.rounds)
  const isSame =
    after.rounds.length === expected.length &&
    after.rounds.every(({ stitches, hasError }, i) => {
      const { counted, wanted } = expected[i]
      return (
        hasError === counted.hasError &&
        stitches.length === wanted.length &&
        stitches.every((s, j) => s.type === counted.stitches[j].type && s.mode === counted.stitches[j].mode && (s.color ?? base) === wanted[j])
      )
    })
  if (!isSame) return { kind: 'refused', row: null }
  const changed = ready.flatMap((l, i) => (out[i].value === rows[l.source].value && out[i].number === rows[l.source].number ? [] : [i]))
  return { kind: 'done', rows: out, changed }
}

/** Le rang finit par une maille coulée que le compte ignore. */
function isJoin(round: Round, available: number, length: number): boolean {
  const builder = new RoundBuilder(available, null)
  builder.run(round.nodes)
  return builder.stitches.length === length + 1
}

/** La maille coulée de fermeture reste écrite, sans compter. */
const closing = (items: Item[]): Item[] => {
  const last = items.findLastIndex((it) => hasStitch(it.nodes))
  return items.map((it, i) => (i === last ? { ...it, nodes: [] } : it))
}
