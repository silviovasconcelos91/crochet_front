import { consumption, RoundBuilder } from './core/counter'
import { nameOf } from './core/palette'
import { parse } from './core/parser'
import type { CountedRound, Item, Node, Round, Stitch } from './core/types'
import { fold } from './core/text'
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
  /** Le motif répété est d'une seule couleur. */
  plain?: boolean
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

/** Pour comparer deux écritures d'une même chose : « (1ms, 1 aug) x 3 » et « [ms,1aug]x3 ». */
const essence = (text: string) => fold(text).replace(/ /g, '').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/(?<!\d)1(?=[a-z(])/g, '')

const holdsNote = (text: string) => /^\s*#/m.test(text)

/** Écrit un rang dans les couleurs voulues, en ne réécrivant que ce qui est coupé. */
class Writer {
  private position = 0
  private consumed = 0
  private readonly wanted: string[]
  private readonly available: number
  private readonly raw: string
  private readonly style: Style

  /** `raw` : les instructions avec leurs notes ; les places des `Item` s'y rapportent. */
  constructor(wanted: string[], available: number, raw: string) {
    this.wanted = wanted
    this.available = available
    this.raw = raw
    this.style = styleOf(raw)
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

  /** Découpe des instructions qui se suivent. Ce qui ne dessine rien reste écrit à sa place. */
  private write(items: Item[]): Piece[] {
    const out: Piece[] = []
    let end = items[0]?.from ?? 0
    let dropped = false
    for (const item of items) {
      const gap = this.raw.slice(end, item.from)
      end = item.to
      if (isColor(item)) {
        dropped = true
        continue
      }
      const pieces = hasStitch(item.nodes) ? this.cut(item) : [this.silent(item)]
      if (pieces.length) pieces[0] = { ...pieces[0], gap: dropped || !gap ? ', ' : gap, loose: dropped }
      out.push(...pieces)
      dropped = false
    }
    return out
  }

  private silent({ from, to }: Item): Piece {
    return this.piece({ body: this.raw.slice(from, to), loose: false })
  }

  private cut({ nodes, inner }: Item): Piece[] {
    const [node] = nodes
    if (inner) {
      const isLoop = nodes.length === 1 && (node.kind === 'repeat' || node.kind === 'all') && !inner.some((it) => it.nodes.includes(node))
      return isLoop ? this.loop(() => this.write(inner), this.times(node)) : this.write(inner)
    }
    return nodes.flatMap((n): Piece[] => {
      if (n.kind === 'stitch') return this.stitches(n)
      if (n.kind !== 'repeat' && n.kind !== 'all') return []
      return this.loop(() => this.cut({ from: 0, to: 0, nodes: n.body }), this.times(n))
    })
  }

  private times(node: Node): number {
    if (node.kind === 'repeat') return node.times
    const step = node.kind === 'all' ? consumption(node.body) : 0
    return step > 0 ? Math.floor(Math.max(0, this.available - this.consumed) / step) : 0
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

  private loop(write: () => Piece[], times: number): Piece[] {
    const groups: { key: string; pass: Piece[]; times: number }[] = []
    for (let i = 0; i < times; i++) {
      const pass = this.glue(write())
      pass[0] = { ...pass[0], gap: ', ', loose: true }
      const key = JSON.stringify(pass)
      const last = groups.at(-1)
      if (last?.key === key) last.times++
      else groups.push({ key, pass, times: 1 })
    }
    return groups.flatMap(({ pass, times }) => {
      if (times === 1) return pass
      if (pass.length === 1 && isUniform(pass[0]) && pass[0].run) {
        const { word, count } = pass[0].run
        return this.run(word, count * times, pass[0].entry!)
      }
      const entry = pass.find((p) => p.entry !== null)!.entry
      const exit = pass.findLast((p) => p.exit !== null)!.exit
      // La couleur du début ne se redit dans le motif que s'il finit sur une autre.
      const start = entry === exit ? entry : null
      return this.piece({ entry: start, exit, body: this.render(pass, start).text, times, plain: pass.every((p) => p.entry === null || (isUniform(p) && p.entry === entry)) })
    })
  }

  /** Comme on l'écrirait ici. */
  private canonical(p: Piece): string {
    return p.times === 1 ? p.body : `${this.style.open}${p.body}${this.style.close} x${p.times}`
  }

  private text = (p: Piece): string => p.written ?? this.canonical(p)

  /** Recoller cette pièce ne perd aucun mot. */
  private isFree = (p: Piece): boolean =>
    p.written === undefined || (!holdsNote(p.written) && essence(p.written) === essence(this.canonical(p)))

  /** Recolle ce qu'une ancienne couleur avait séparé : « 2 ms, 4 ms » redevient « 6 ms ». */
  private glue(pieces: Piece[]): Piece[] {
    const out: Piece[] = []
    const isSilent = (p: Piece) => p.entry === null && p.exit === null
    const isAlike = (a: Piece, b: Piece) =>
      this.isFree(a) && this.isFree(b) && !b.gap.includes('\n') &&
      (isSilent(a) || isSilent(b) || (isUniform(a) && isUniform(b) && a.entry === b.entry))
    const canJoin = (a: Piece, b: Piece) => b.loose && isAlike(a, b)
    /** Les pièces à partir de `from` écrivent-elles une fois ce motif ? */
    const spells = (from: number, loop: Piece) => {
      const part = out.slice(from)
      return (
        part.every((p, i) => p.times === 1 && (isSilent(p) || p.entry === loop.entry) && (i === 0 || isAlike(part[i - 1], p))) &&
        essence(part.map((p, i) => (i ? p.gap : '') + p.body).join('')) === essence(loop.body)
      )
    }
    const isMotif = (p: Piece) => p.times > 1 && p.plain === true && isUniform(p)
    for (const next of pieces) {
      let p = next
      const last = out.at(-1)
      if (last && canJoin(last, p)) {
        if (last.run && p.run && last.run.word === p.run.word) {
          p = { ...this.run(p.run.word, last.run.count + p.run.count, p.entry!), gap: last.gap, loose: last.loose }
          out.pop()
        } else if (isMotif(last) && isMotif(p) && last.body === p.body) {
          p = { ...last, times: last.times + p.times, written: undefined }
          out.pop()
        }
      }
      // « 1 ms, 1 aug, (1 ms, 1 aug) x5 » : le motif répété absorbe ses copies écrites avant…
      for (let i = out.length - 1; isMotif(p) && i >= 0 && canJoin(out[out.length - 1], p); i--) {
        if (!spells(i, p)) continue
        p = { ...p, times: p.times + 1, gap: out[i].gap, loose: out[i].loose, written: undefined }
        out.length = i
        i = out.length
      }
      out.push(p)
      // … ou après.
      for (let i = out.length - 2; i >= 0 && isAlike(out[i], out[i + 1]); i--) {
        if (out[i].times === 1) continue
        if (isMotif(out[i]) && canJoin(out[i], out[i + 1]) && spells(i + 1, out[i])) {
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
  private item(item: Item): Piece[] {
    const written = this.raw.slice(item.from, item.to)
    const start = this.position
    const before = this.consumed
    const pieces = this.glue(this.cut(item))
    const colors = this.wanted.slice(start, this.position)
    if (!colors.length) return [this.silent(item)]
    const entry = colors[0]
    if (colors.every((c) => c === entry) && !hasColor(item.nodes)) {
      if (pieces.length === 1) return [{ ...pieces[0], written, loose: false }]
      return [this.piece({ entry, exit: entry, body: written, written, loose: false })]
    }
    const asWritten = new RoundBuilder(this.available, entry)
    asWritten.consumed = before
    asWritten.run(item.nodes)
    if (asWritten.stitches.every((s, i) => s.color === colors[i])) {
      return [this.piece({ entry, exit: asWritten.color, body: written, written, loose: false })]
    }
    // Une note prise au milieu de ce qu'on découpe n'aurait plus de place.
    if (holdsNote(written)) throw new Refusal()
    return pieces
  }

  /** `leave` : couleur à laisser en cours pour la ligne d'après. */
  row(items: Item[], color: string | null, leave: string | null): string {
    const { raw } = this
    const first = items[0].from
    const pieces: Piece[] = []
    let gap = ''
    let end = first
    let dropped = false
    const lastStitch = items.findLastIndex((it) => hasStitch(it.nodes))
    // « cercle magique (6) » : ses mailles ne sont écrites nulle part.
    const bareRing = lastStitch < 0

    items.forEach((item, i) => {
      gap += raw.slice(end, item.from)
      end = item.to
      const [only] = item.nodes
      if (isColor(item)) {
        if (i < lastStitch || bareRing) {
          dropped = true
          return
        }
        // Après la dernière maille : elle prépare le rang d'après.
        pieces.push({ ...this.silent(item), exit: (only as Node & { kind: 'color' }).color, gap })
        gap = ''
        return
      }
      let next: Piece[]
      if (bareRing && only?.kind === 'ring' && this.position === 0) {
        const written = raw.slice(item.from, item.to)
        next = this.stitches({ kind: 'stitch', type: 'ms', mode: 'single', count: this.wanted.length })
        if (next.length === 1) next = [{ ...next[0], run: undefined, body: written, written, loose: false }]
        else next.push(this.piece({ body: `dans un ${/anneau/i.test(written) ? 'anneau' : 'cercle'} magique`, gap: ' ', loose: false }))
      } else {
        next = hasStitch(item.nodes) ? this.item(item) : [this.silent(item)]
      }
      if (dropped && !gap.includes('\n')) gap = gap.trim() ? gap.replace(/ {2,}/g, ' ').replace(/ ,/g, ',') : ', '
      if (next.length) next[0] = { ...next[0], gap, loose: next[0].loose || dropped }
      pieces.push(...next)
      gap = ''
      dropped = false
    })
    const done = this.render(this.glue(pieces), color)
    // Une note écrite entre la première couleur et la première maille.
    const lead = pieces[0].gap.includes('\n') ? pieces[0].gap : ''
    const back = leave !== null && done.color !== leave ? ` [${nameOf(leave)}]` : ''
    return (raw.slice(0, first) + lead + done.text + back + raw.slice(end)).replace(/^\s*\n/, '')
  }
}

const isColor = ({ nodes, inner }: Item) => !inner && nodes.length === 1 && nodes[0].kind === 'color'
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

/** Une couleur seule, sur une ligne d'avant, que le moteur ajoute au début de ce rang. */
function pendingColor({ nodes: [first], items }: Round): string | null {
  return first?.kind === 'color' && !items.some((it) => it.nodes.includes(first)) ? first.color : null
}

/** Un seul texte suffit pour tous les rangs de la ligne. */
function isEven({ rounds }: Line): boolean {
  const [first] = rounds
  return rounds.every((r) => same(r.wanted, first.wanted)) || rounds.every((r) => r.wanted.every((c) => c === first.wanted[0]))
}

const RANGE = /^(.*?)(\d+)(\D+)(\d+)(.*)$/s
const isRange = (number: string) => readNumber(number)?.includes('-') ?? false

/** Sépare « 4-7 » en lignes qui ne décrivent que des rangs pareils. Les rangs non dessinés gardent la leur. */
function split(row: StepRow, sizes: number[]): StepRow[] {
  const [, before, start, between, stop, after] = RANGE.exec(row.number)!
  let from = Number(start)
  const rest = Number(stop) - from + 1 - sizes.reduce((sum, n) => sum + n, 0)
  return [...sizes, ...(rest > 0 ? [rest] : [])].map((size, i) => {
    const number = `${before}${from}${size > 1 ? `${/[-‐-―−]/.test(between) ? between : '-'}${from + size - 1}` : ''}${after}`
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
  /** Couleur en cours avant cette ligne, dans le texte de départ. */
  entry: string | null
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
  const lines: Line[] = rows.map((row, source) => ({ source, row, rounds: [], entry: null }))
  const original = new Map(parse(stepSource(rows)).rounds.map((r) => [r.line, r]))
  let running = base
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
    const round = original.get(line)!
    lines[line - 1].entry ??= pendingColor(round) ?? running
    running = read(round, available, running, stitches.length).exit
    start += stitches.length
    available = stitches.length
  }

  const uneven = [...pickedLines].filter((i) => !isEven(lines[i]))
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
      return [{ ...line, rounds: rounds.map((r, i) => ({ ...r, wanted: everywhere[i] })) }]
    }
    const groups: Line['rounds'][] = []
    for (const r of rounds) {
      const group = groups.at(-1)
      if (group && same(group[0].wanted, r.wanted)) group.push(r)
      else groups.push([r])
    }
    if (!isRange(row.number)) return [line]
    return split(row, groups.map((g) => g.length)).map((part, i) => ({ source, row: part, rounds: groups[i] ?? [], entry: i === 0 ? line.entry : null }))
  })

  let color = base
  const parsed = parse(stepSource(ready.map((l) => l.row)))
  const out: StepRow[] = []
  let failed: number | null = null
  for (const [i, { row, rounds, source }] of ready.entries()) {
    const round = parsed.rounds.find((r) => r.line === i + 1)
    out.push(row)
    if (!round || !rounds.length) continue
    color = pendingColor(round) ?? color
    // Une ligne où la couleur change d'un rang à l'autre a besoin de celle qu'elle avait en entrant.
    const next = ready.slice(i + 1).find((l) => l.rounds.length)
    const leave = next && !isEven(next) ? next.entry : null
    try {
      const passes = (r: Round, entry: string) => {
        let exit = entry
        const fits = rounds.every(({ wanted, available: below }) => {
          const seen = read(r, below, exit, wanted.length)
          exit = seen.exit
          return same(seen.colors, wanted)
        })
        return fits && (leave === null || exit === leave) ? exit : null
      }
      let exit = passes(round, color)
      for (const entry of exit === null ? [color, null] : []) {
        const raw = withBrackets(row.value)
        const { at } = readable(raw)
        const offset = linePrefix(row.number).length
        const { wanted, available: below } = rounds[0]
        const items = (isJoin(round, below, wanted.length) ? closing(round.items) : round.items).map(function place(it): Item {
          return { ...it, from: at[it.from - offset], to: at[it.to - offset - 1] + 1, inner: it.inner?.map(place) }
        })
        const value = new Writer(wanted, below, raw).row(items, entry, leave)
        if (!same(quiet(row.value), quiet(value))) throw new Refusal()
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

/** Ce qui se lit sans se dessiner : rien ne doit s'en perdre en réécrivant un rang. */
function quiet(value: string): string[] {
  const bracketed = withBrackets(value)
  const notes = bracketed.split('\n').filter((l) => l.trimStart().startsWith('#')).map((l) => l.trim())
  const words = fold(readable(bracketed).text)
  const marks = [/\bfermer\b/, /\b(?:cm|cercle|anneau)\b/, /\b(?:ml|en l'air)\b/, /\b(?:premiere|1ere|1re|joindre|pour fermer)\b/]
  return [...notes, ...marks.filter((m) => m.test(words)).map(String)]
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
  return items.map((it, i) => {
    if (i !== last) return it
    return it.inner && it.nodes.length > 1 ? { ...it, inner: closing(it.inner) } : { ...it, nodes: [], inner: undefined }
  })
}
