import { COLORS, findColor } from './colors'
import { MAX_DEPTH, MAX_NUMBER, MAX_ROUNDS } from './limits'
import { fold, suggest } from './text'
import type { Diagnostic, Item, Node, ParseResult, Round, StitchMode, StitchType } from './types'

/** Stops reading the current line. Offsets are relative to the line. */
class LineError extends Error {
  readonly from: number
  readonly to: number

  constructor(message: string, from: number, to: number) {
    super(message)
    this.from = from
    this.to = to
  }
}

const HEADER =
  /^ *(?:rangs?|tours?|rg|r|t) *(\d+)(?:-(?:r|t)?(\d+)\b| +- +(?:r|t)?(\d+)\b(?! *[a-z(])| *(?:a|au) *(?:rang|tour|r|t)? *(\d+)\b)? *(?:[:.)-])? */

const STITCHES: [RegExp, StitchType, StitchMode][] = [
  [/(?:ms|mailles? serrees?)\b/y, 'ms', 'single'],
  [/(?:db|demi[- ]brides?)\b/y, 'db', 'single'],
  [/(?:br|brides?)\b/y, 'br', 'single'],
  [/(?:mc|mailles? coulees?)\b/y, 'mc', 'single'],
  [/(?:aug|augmentations?)\b/y, 'ms', 'aug'],
  [/(?:dim|diminutions?)(?: inv(?:isibles?)?)?\b/y, 'ms', 'dim'],
]

const VOCABULARY = [
  'ms', 'db', 'br', 'mc', 'ml', 'cm', 'aug', 'dim', 'fermer', 'couleur', 'maille', 'mailles', 'serrée', 'serrées',
  'coulée', 'bride', 'brides', 'demi-bride', 'augmentation', 'augmentations', 'diminution', 'diminutions',
  'cercle', 'magique', 'chaque', 'tour', 'rang', 'fois',
]

const RING = /(?:dans )?(?:un |le |1 )?(?:cm|(?:cercle|anneau) magique)\b|dans (?:un |le )?(?:cercle|anneau)\b/y
const CHAIN = /(?:ml|mailles? en l'air)\b/y
const WHOLE_ROUND = /tout (?:le tour|le rang|autour)\b/y
const EACH_STITCH = /dans (?:chaque (?:maille|ms|m)|toutes les (?:mailles|ms|m))\b/y
const SAME_STITCH = /dans la meme (?:maille|ms|m)\b/y
const NEXT_STITCHES = /dans les (\d+) (?:prochaines )?(?:mailles|ms|m)(?: suivantes)?\b/y
const NEXT_STITCH = /dans la (?:prochaine )?(?:maille|ms|m)(?: suivante)?\b/y
const JOIN = /(?:dans la (?:premiere|1ere|1re) (?:maille|ms|m)|pour (?:fermer|joindre))(?: (?:le|du) (?:tour|rang))?\b/y
const TOGETHER = /ensemble\b/y
const TIMES = /(?:repeter )?x *(\d+)(?: *fois\b)?|(?:repeter |a repeter )?(\d+) *fois\b/y
/** Unnumbered lines without any of this are prose, not rounds. */
const LOOKS_LIKE_ROUND = /^ *[\d([*]|\b(?:ms|db|br|mc|aug|dim)\b|maille|bride|augment|diminu/
const ONLY_PAIRS = 'Seules les augmentations et diminutions de 2 mailles sont gérées.'

const FILLER = /(?:[ ,;.+]|(?:puis|et|de)\b)+/y

class LineReader {
  pos = 0
  closed = false
  readonly warnings: string[] = []
  /** Instructions of the group read last; at the end, those of the round itself. */
  written: Item[] | undefined
  private depth = 0
  /** The current group already holds a stitch. */
  private afterStitch = false

  private readonly text: string
  private readonly raw: string

  constructor(text: string, raw: string) {
    this.text = text
    this.raw = raw
  }

  private eat(re: RegExp): RegExpExecArray | null {
    re.lastIndex = this.pos
    const m = re.exec(this.text)
    if (m) this.pos = re.lastIndex
    return m
  }

  private spaces() {
    this.eat(/ */y)
  }

  private number(digits: string, end: number): number {
    const n = Number(digits)
    if (n < 1 || n > MAX_NUMBER) {
      throw new LineError(`Nombre hors limite : entre 1 et ${MAX_NUMBER}.`, end - digits.length, end)
    }
    return n
  }

  /** Reads items up to the closing character, or to the end of the line. */
  items(closing: string | null): Node[] {
    const out: Node[] = []
    const written: Item[] = []
    for (;;) {
      this.eat(FILLER)
      if (this.pos >= this.text.length) {
        if (closing) throw new LineError(`Il manque « ${closing} ».`, 0, this.text.length)
        this.written = written
        return out
      }
      if (closing && this.text[this.pos] === closing) {
        if (!out.length) throw new LineError('Groupe vide.', this.pos - 1, this.pos + 1)
        this.pos++
        this.written = written
        return out
      }
      this.afterStitch = hasStitch(out)
      const from = this.pos
      this.written = undefined
      const nodes = this.item()
      const inner = this.written as Item[] | undefined
      const { length } = this.text.slice(from, this.pos).trimEnd()
      written.push({ from, to: from + length, nodes, ...(inner && { inner }) })
      out.push(...nodes)
    }
  }

  private item(): Node[] {
    const start = this.pos
    const color = this.color()
    if (color) return [color]
    if (this.eat(RING)) return [{ kind: 'ring' }]
    if (this.eat(/fermer\b/y)) {
      this.closed = true
      return []
    }

    let count = 1
    const digits = this.eat(/\d+/y)
    if (digits) {
      count = this.number(digits[0], this.pos)
      this.eat(/ *x(?= *[([*])/y)
      this.spaces()
    }
    const open = this.eat(/[([*]/y)
    if (open) return this.group(open[0], digits ? count : null)
    if (this.eat(CHAIN)) {
      const isLast = this.depth === 0 && !this.text.slice(this.pos).trim()
      if (this.afterStitch && !isLast) this.warnings.push('Les mailles en l’air au milieu d’un rang ne sont pas dessinées.')
      return []
    }
    for (const [re, type, mode] of STITCHES) {
      if (this.eat(re)) return this.stitch(type, mode, count, digits !== null, start)
    }
    this.unknown(digits !== null)
  }

  private color(): Node | null {
    const start = this.pos
    const m = this.eat(/\[ *([a-z ]+|#[0-9a-f]{6}) *\]/y)
    if (!m) return null
    const color = findColor(m[1])
    if (color) return { kind: 'color', color }
    this.pos = start
    return null
  }

  private group(open: string, before: number | null): Node[] {
    if (++this.depth > MAX_DEPTH) {
      throw new LineError('Trop de parenthèses imbriquées.', this.pos - 1, this.pos)
    }
    const body = this.items({ '(': ')', '[': ']', '*': '*' }[open]!)
    this.depth--
    this.spaces()
    if (this.eat(WHOLE_ROUND)) return [{ kind: 'all', body }]
    const times = before ?? this.times() ?? 1
    return times === 1 ? body : [{ kind: 'repeat', body, times }]
  }

  private times(): number | null {
    const m = this.eat(TIMES)
    if (!m) return null
    const digits = m[1] ?? m[2]
    const end = m.index + m[0].indexOf(digits) + digits.length
    return this.number(digits, end)
  }

  private stitch(type: StitchType, mode: StitchMode, count: number, explicit: boolean, start: number): Node[] {
    const one = (m: StitchMode, n: number): Node => ({ kind: 'stitch', type, mode: m, count: n })
    /** What « count » stitches worked into each single stitch amount to. */
    const perStitch = (n: number): Node => {
      if (count === 1) return one(mode, n)
      if (count === 2 && mode === 'single') return one('aug', n)
      throw new LineError(ONLY_PAIRS, start, this.pos)
    }
    this.spaces()

    if (type === 'mc' && this.eat(JOIN)) return []
    if (this.eat(WHOLE_ROUND)) {
      if (this.afterStitch && (explicit || mode !== 'single')) {
        this.warnings.push(
          '« tout le tour » ne répète que la dernière maille. Pour répéter toute la suite : « (1 ms, 1 aug) tout le tour ».',
        )
      }
      return [{ kind: 'all', body: [one(mode, count)] }]
    }
    if (this.eat(EACH_STITCH)) return [{ kind: 'all', body: [perStitch(1)] }]

    let node = one(mode, count)
    const next = this.eat(NEXT_STITCHES)
    if (next) {
      const stitches = this.number(next[1], next.index + 'dans les '.length + next[1].length)
      // « 6 ms dans les 6 mailles suivantes » means one in each.
      node = count === stitches ? one(mode, count) : perStitch(stitches)
    } else if (mode === 'single' && count > 1 && this.eat(TOGETHER)) {
      if (count > 2) throw new LineError(ONLY_PAIRS, start, this.pos)
      node = one('dim', 1)
    } else if (this.eat(SAME_STITCH) ?? this.eat(NEXT_STITCH)) {
      node = perStitch(1)
    }
    this.spaces()
    const times = this.times()
    return times === null || times === 1 ? [node] : [{ kind: 'repeat', body: [node], times }]
  }

  private unknown(afterNumber: boolean): never {
    const word = this.eat(/[a-z][a-z'-]*/y)
    if (word) {
      const to = this.pos
      const raw = this.raw.slice(word.index, to)
      if (/^mailles?$/.test(word[0])) {
        throw new LineError('Précise le type de maille, par exemple « ms ».', word.index, to)
      }
      if (findColor(word[0])) {
        throw new LineError(`Pour changer de couleur, écris « [${raw}] » ou tape « / ».`, word.index, to)
      }
      const hint = suggest(word[0], [...VOCABULARY, ...Object.keys(COLORS)])
      throw new LineError(
        `Mot inconnu : « ${raw} ».${hint ? ` Tu voulais dire « ${hint} » ?` : ''}`,
        word.index,
        to,
      )
    }
    if (this.pos >= this.text.length || afterNumber) {
      throw new LineError('Il manque le nom de la maille après le nombre.', Math.max(0, this.pos - 1), this.pos)
    }
    throw new LineError(`Caractère inattendu : « ${this.raw[this.pos]} ».`, this.pos, this.pos + 1)
  }
}

const hasStitch = (nodes: Node[]): boolean =>
  nodes.some((n) => n.kind === 'stitch' || ((n.kind === 'repeat' || n.kind === 'all') && hasStitch(n.body)))

/** Splits « 6 aug (12) » into the instructions and the declared count. */
function splitDeclared(body: string): { end: number; declared: number | null } {
  const m = /[([] *(\d{1,6}) *(m|ms|mailles?)? *[)\]] *\.? *$/.exec(body)
  if (!m) return { end: body.length, declared: null }
  const before = body.slice(0, m.index)
  const readable = /\b(?:ms|db|br|mc|aug|dim)\b|maille|bride|augmentation|diminution/.test(before)
  if (!before.trim() || (m[2] && !readable)) return { end: body.length, declared: null }
  return { end: m.index, declared: Number(m[1]) }
}

export function parse(source: string): ParseResult {
  const rounds: Round[] = []
  const diagnostics: Diagnostic[] = []
  let closed = false
  let lastNumber = 0
  let pendingColor: string | null = null
  let offset = 0

  source.split('\n').forEach((raw, index) => {
    const line = index + 1
    const lineStart = offset
    offset += raw.length + 1
    const text = fold(raw)
    if (!text.trim() || text.trimStart().startsWith('#')) return

    const report = (message: string, from: number, to: number, severity: Diagnostic['severity'] = 'error') =>
      diagnostics.push({ line, from: lineStart + from, to: lineStart + to, severity, message })

    const colorLine = /^ *couleur *:? */.exec(text)
    if (colorLine) {
      const name = raw.slice(colorLine[0].length).trim()
      const color = findColor(name)
      if (color) {
        pendingColor = color
      } else {
        const hint = suggest(fold(name), Object.keys(COLORS))
        const from = colorLine[0].length
        report(
          name ? `Couleur inconnue : « ${name} ».${hint ? ` Tu voulais dire « ${hint} » ?` : ''}` : 'Il manque le nom de la couleur.',
          name ? from : 0,
          name ? from + name.length : raw.length,
        )
      }
      return
    }

    const header = HEADER.exec(text)
    const looksLikeRound = header !== null || LOOKS_LIKE_ROUND.test(text)
    const first = header ? Number(header[1]) : lastNumber + 1
    const last = header ? Number(header[2] ?? header[3] ?? header[4] ?? header[1]) : first
    const round: Round = {
      line,
      from: lineStart,
      to: lineStart + raw.length,
      numbered: header !== null,
      first,
      last,
      nodes: [],
      items: [],
      declared: null,
      unreadable: false,
    }

    try {
      if (last < first || first < 1 || last > MAX_ROUNDS) {
        round.last = round.first = lastNumber + 1
        const message = last < first ? 'Plage de rangs à l’envers.' : `Numéro de rang hors limite : entre 1 et ${MAX_ROUNDS}.`
        throw new LineError(message, 0, header![0].trimEnd().length)
      }
      const bodyStart = header ? header[0].length : 0
      const { end, declared } = splitDeclared(text.slice(bodyStart))
      const reader = new LineReader(text.slice(0, bodyStart + end), raw)
      reader.pos = bodyStart
      round.nodes = reader.items(null)
      round.items = reader.written ?? []
      round.declared = declared

      if (closed) {
        report('Il y a un rang après « fermer ».', 0, raw.length, 'warning')
        closed = false
      }
      if (reader.closed) closed = true
      for (const message of reader.warnings) report(message, 0, raw.length, 'warning')
      const isRing = round.nodes.some((n) => n.kind === 'ring')
      if (isRing && !hasStitch(round.nodes)) {
        if (declared) round.nodes.push({ kind: 'stitch', type: 'ms', mode: 'single', count: Math.min(declared, MAX_NUMBER) })
        else if (header) {
          throw new LineError('Combien de mailles dans le cercle ? Écris par exemple « 6 ms dans un cm ».', 0, raw.length)
        }
      }
      if (!hasStitch(round.nodes)) {
        const color = round.nodes.find((n) => n.kind === 'color')
        if (color?.kind === 'color') pendingColor = color.color
        if (reader.closed || round.nodes.length) return
        throw new LineError('Rang vide.', 0, raw.length)
      }
    } catch (e) {
      if (!(e instanceof LineError)) throw e
      if (!looksLikeRound) {
        const isGuess = e.message.includes('Tu voulais dire')
        report(isGuess ? e.message : `${e.message} Pour une note, commence la ligne par « # ».`, e.from, e.to)
        return
      }
      report(e.message, e.from, e.to)
      round.nodes = []
      round.items = []
      round.unreadable = true
    }

    if (!round.unreadable && pendingColor) {
      round.nodes.unshift({ kind: 'color', color: pendingColor })
      pendingColor = null
    }
    lastNumber = round.last
    rounds.push(round)
  })

  return { rounds, closed, diagnostics }
}
