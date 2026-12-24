import { evenAngles, sectionsFor, type Section } from './section'
import { facing } from './surface'
import type { CountedRound, CountResult, Diagnostic, PlacedStitch, ProfilePoint, Shape, Stitch, StitchType } from './types'

/** Heights in stitch widths. */
const HEIGHT: Record<StitchType, number> = { mc: 0.3, ms: 1, db: 1.5, br: 2 }

/** Above this many stitches, « fermer » leaves a visible flat pucker. */
const MAX_CLOSABLE = 12
/** How far the two stitches of an increase lean towards each other, in stitch widths. */
const AUG_LEAN = 0.14
const DIM_WIDTH = 1.25

export interface ShapeOptions {
  stuffed: boolean
  /** Pressed flat, like an ear. Stuffing is then ignored. */
  flattened?: boolean
  /** The opening is sewn shut in a line, like the top of an arm. */
  pinched?: boolean
}

interface OutlinePoint {
  r: number
  y: number
}

interface Outline {
  points: OutlinePoint[]
  /** Fabric length between point i and point i + 1. */
  lengths: number[]
  maxRadius: number[]
}

const radiusFor = (stitches: number) => stitches / (2 * Math.PI)

const roundHeight = (stitches: Stitch[]) =>
  stitches.reduce((sum, s) => sum + HEIGHT[s.type], 0) / stitches.length

/** Direct reading of the stitch counts: right for a piece lying unstuffed. */
function directOutline(rounds: CountedRound[], closed: boolean): Outline {
  const heights = rounds.map((r) => roundHeight(r.stitches))
  const radii = rounds.map((r) => radiusFor(r.stitches.length))
  const start = Math.max(0, radii[0] - heights[0])
  const points: OutlinePoint[] = [{ r: start, y: 0 }]
  rounds.forEach((_, i) => {
    const previous = points[i]
    const dr = radii[i] - previous.r
    points.push({ r: radii[i], y: previous.y + Math.sqrt(Math.max(0, heights[i] ** 2 - dr ** 2)) })
  })
  const lengths = [...heights]
  const maxRadius = [start, ...radii]
  if (closed) {
    const last = points[points.length - 1]
    points.push({ r: 0, y: last.y })
    lengths.push(last.r)
    maxRadius.push(0)
  }
  return { points, lengths, maxRadius }
}

/** Restores fabric lengths and radius limits, sweeping both ways so corrections travel fast. */
function constrain({ points, lengths, maxRadius }: Outline, sweeps: number) {
  const clamp = (i: number) => {
    points[i].r = Math.min(maxRadius[i], Math.max(0, points[i].r))
  }
  const link = (i: number) => {
    const a = points[i]
    const b = points[i + 1]
    const dr = b.r - a.r
    const dy = b.y - a.y
    const d = Math.hypot(dr, dy)
    if (d < 1e-9) {
      b.y += lengths[i]
      return
    }
    const k = (d - lengths[i]) / d / 2
    a.r += dr * k
    a.y += dy * k
    b.r -= dr * k
    b.y -= dy * k
    clamp(i)
    clamp(i + 1)
  }
  for (let s = 0; s < sweeps; s++) {
    for (let i = 0; i < lengths.length; i++) link(i)
    for (let i = lengths.length - 1; i >= 0; i--) link(i)
  }
}

/** Pushes the outline towards the largest volume its fabric allows, as stuffing does. */
function inflate(outline: Outline) {
  const { points } = outline
  const steps = 250
  for (let step = 0; step < steps; step++) {
    const strength = 0.12 * (1 - step / steps)
    const push = points.map(() => ({ r: 0, y: 0 }))
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]
      const b = points[i + 1]
      const dy = b.y - a.y
      const area = a.r * a.r + a.r * b.r + b.r * b.r
      // Gradient of the volume of a truncated cone.
      push[i].r += dy * (2 * a.r + b.r)
      push[i + 1].r += dy * (2 * b.r + a.r)
      push[i].y -= area
      push[i + 1].y += area
    }
    points.forEach((p, i) => {
      const k = strength / (3 * Math.max(p.r, 0.5))
      p.r += push[i].r * k
      p.y += push[i].y * k
    })
    constrain(outline, 4)
  }
  constrain(outline, 60)
  const bottom = Math.min(...points.map((p) => p.y))
  for (const p of points) p.y -= bottom
}

/** Pressed flat, the middle of each round lies at full length while its edges widen: take a bit of both. */
function flattenOutline({ points, lengths }: Outline, sections: Section[]) {
  for (let i = 1; i < points.length; i++) {
    const h = lengths[i - 1]
    const spread = 0.6 * (sections[i].a - sections[i - 1].a)
    points[i].y = points[i - 1].y + Math.sqrt(Math.max(0.1 * h * h, h * h - spread * spread))
  }
}

function placeRound(round: CountedRound, index: number, from: ProfilePoint, to: ProfilePoint, out: PlacedStitch[]) {
  const n = round.stitches.length
  const a = (from.a + to.a) / 2
  const b = (from.b + to.b) / 2
  const angleFor = evenAngles({ a, b })
  const width = ((from.r + to.r) / 2) * ((2 * Math.PI) / n)
  let firstOfPair = true

  round.stitches.forEach((stitch, i) => {
    let lean = 0
    if (stitch.mode === 'aug') {
      lean = firstOfPair ? AUG_LEAN : -AUG_LEAN
      firstOfPair = !firstOfPair
    }
    const angle = angleFor((i + 0.5 + lean) / n)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    out.push({
      position: [a * cos, (from.y + to.y) / 2, b * sin],
      ...facing(from, to, angle),
      width: width * (stitch.mode === 'dim' ? DIM_WIDTH : 1),
      height: Math.hypot((to.a - from.a) * cos, to.y - from.y, (to.b - from.b) * sin),
      color: stitch.color,
      round: index,
    })
  })
}

function warnings(rounds: CountedRound[], closed: boolean): Diagnostic[] {
  const out: Diagnostic[] = []
  const warn = ({ line, from, to }: CountedRound, message: string) => {
    if (out.at(-1)?.line !== line || out.at(-1)?.message !== message) {
      out.push({ line, from, to, severity: 'warning', message })
    }
  }
  for (let i = 1; i < rounds.length; i++) {
    const change = radiusFor(rounds[i].stitches.length) - radiusFor(rounds[i - 1].stitches.length)
    if (Math.abs(change) <= roundHeight(rounds[i].stitches)) continue
    warn(
      rounds[i],
      change > 0
        ? 'Beaucoup d’augmentations : ce rang va gondoler, la 3D ne le montre pas.'
        : 'Beaucoup de diminutions : ce rang va froncer, la 3D ne le montre pas.',
    )
  }
  const last = rounds.at(-1)
  if (closed && last && last.stitches.length > MAX_CLOSABLE) {
    warn(last, `Ouverture large à fermer (${last.stitches.length} mailles) : diminue encore avant « fermer ».`)
  }
  return out
}

export function buildShape(
  { rounds, closed }: CountResult,
  { stuffed, flattened = false, pinched = false }: ShapeOptions,
): Shape {
  if (!rounds.length) return { stitches: [], profile: [], width: 0, height: 0, depth: 0, diagnostics: [] }

  const outline = directOutline(rounds, closed)
  if (stuffed && !flattened) inflate(outline)
  const sections = sectionsFor(outline.points.map((p) => p.r), { flattened, pinched })
  if (flattened) flattenOutline(outline, sections)

  const points: ProfilePoint[] = outline.points.map((p, i) => ({ ...p, ...sections[i] }))
  const stitches: PlacedStitch[] = []
  rounds.forEach((round, i) => placeRound(round, i, points[i], points[i + 1], stitches))

  const ys = points.map((p) => p.y)
  return {
    stitches,
    profile: points,
    width: 2 * Math.max(...points.map((p) => p.a)),
    depth: 2 * Math.max(...points.map((p) => p.b)),
    height: Math.max(...ys) - Math.min(...ys),
    diagnostics: warnings(rounds, closed),
  }
}
