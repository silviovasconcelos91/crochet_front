export type Severity = 'error' | 'warning'

export interface Diagnostic {
  /** 1-based line number. */
  line: number
  /** Absolute offsets in the source text. */
  from: number
  to: number
  severity: Severity
  message: string
}

/** Where a round comes from in the source text. */
export interface SourceSpan {
  line: number
  from: number
  to: number
}

export type StitchType = 'ms' | 'db' | 'br' | 'mc'
export type StitchMode = 'single' | 'aug' | 'dim'

export type Node =
  | { kind: 'stitch'; type: StitchType; mode: StitchMode; count: number }
  | { kind: 'repeat'; body: Node[]; times: number }
  /** Repeats its body over all remaining stitches of the round below. */
  | { kind: 'all'; body: Node[] }
  | { kind: 'color'; color: string }
  | { kind: 'ring' }

/** What one instruction of a round says, and where. Offsets are relative to the line. */
export interface Item {
  from: number
  to: number
  nodes: Node[]
  /** What a group holds. */
  inner?: Item[]
}

/** One source line describing one round, or a range of identical rounds. */
export interface Round extends SourceSpan {
  /** The line carries its own number. */
  numbered: boolean
  first: number
  last: number
  nodes: Node[]
  /** The same nodes, as they are written. */
  items: Item[]
  declared: number | null
  /** The line could not be read: it is not drawn. */
  unreadable: boolean
}

export interface ParseResult {
  rounds: Round[]
  /** The piece ends with « fermer ». */
  closed: boolean
  diagnostics: Diagnostic[]
}

export interface Stitch {
  type: StitchType
  mode: StitchMode
  /** null = the piece's starting color. */
  color: string | null
}

export interface CountedRound extends SourceSpan {
  number: number
  stitches: Stitch[]
  hasError: boolean
}

export interface CountResult {
  rounds: CountedRound[]
  closed: boolean
  diagnostics: Diagnostic[]
}

export type Vec3 = [number, number, number]

export interface PlacedStitch {
  position: Vec3
  /** Unit vector along the fabric, towards the next round. */
  up: Vec3
  /** Unit vector pointing out of the fabric. */
  normal: Vec3
  width: number
  height: number
  color: string | null
  /** Index in CountResult.rounds. */
  round: number
}

export interface ProfilePoint {
  /** Radius the round would have if it were a circle. */
  r: number
  /** Half-axes of the actual section, along x and z. */
  a: number
  b: number
  y: number
}

export interface Shape {
  stitches: PlacedStitch[]
  /** Piece outline: start edge, then the top edge of each round, then the closing point if any. */
  profile: ProfilePoint[]
  /** In stitch widths. */
  width: number
  height: number
  /** Front to back. */
  depth: number
  diagnostics: Diagnostic[]
}
