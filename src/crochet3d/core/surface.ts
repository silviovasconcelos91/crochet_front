import type { ProfilePoint, Shape, Vec3 } from './types'

/**
 * Coordinates on a piece: `round` counts rounds from the start (fractions fall
 * between two rounds), `angle` goes around it, with +z as the front.
 * An open piece gets one extra step: a virtual lid closing its opening.
 */
export interface SurfaceSpot {
  round: number
  angle: number
}

export interface SurfaceFrame {
  position: Vec3
  normal: Vec3
  /** Along the fabric, towards the next round. */
  up: Vec3
}

type Outline = Pick<Shape, 'profile'>

const cross = (p: Vec3, q: Vec3): Vec3 => [
  p[1] * q[2] - p[2] * q[1],
  p[2] * q[0] - p[0] * q[2],
  p[0] * q[1] - p[1] * q[0],
]
const unit = (v: Vec3, fallback: Vec3): Vec3 => {
  const length = Math.hypot(...v)
  return length < 1e-9 ? fallback : [v[0] / length, v[1] / length, v[2] / length]
}
const mix = (p: Vec3, q: Vec3, t: number): Vec3 => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
  p[2] + (q[2] - p[2]) * t,
]
const at = (p: ProfilePoint, angle: number): Vec3 => [p.a * Math.cos(angle), p.y, p.b * Math.sin(angle)]

/** The outline with its lid, if the piece is open. */
export function closedProfile(profile: ProfilePoint[]): ProfilePoint[] {
  const last = profile.at(-1)
  return last && last.r > 1e-6 ? [...profile, { r: 0, a: 0, b: 0, y: last.y }] : profile
}

/** The highest `round` on this piece: its closing point, or the middle of its opening. */
export const surfaceEnd = ({ profile }: Outline) => Math.max(0, closedProfile(profile).length - 1)

/** Orientation of the fabric between two outline points. */
export function facing(from: ProfilePoint, to: ProfilePoint, angle: number): { up: Vec3; normal: Vec3 } {
  const p = at(from, angle)
  const q = at(to, angle)
  const up = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [0, 1, 0])
  const around: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)]
  const tangent = unit([-(from.a + to.a) * Math.sin(angle), 0, (from.b + to.b) * Math.cos(angle)], around)
  return { up, normal: unit(cross(up, tangent), [Math.cos(angle), 0, Math.sin(angle)]) }
}

export function surfaceAt(shape: Outline, round: number, angle: number): SurfaceFrame {
  const profile = closedProfile(shape.profile)
  const end = profile.length - 1
  if (end < 1) return { position: [0, 0, 0], normal: [0, 1, 0], up: [0, 0, 1] }

  const u = Math.min(Math.max(round, 0), end)
  const i = Math.min(Math.floor(u), end - 1)
  const position = mix(at(profile[i], angle), at(profile[i + 1], angle), u - i)

  // Blend with the neighbour segment, or pieces dragged along would jerk at each round.
  const centered = Math.min(Math.max(u - 0.5, 0), end - 1)
  const first = Math.floor(centered)
  const second = Math.min(first + 1, end - 1)
  const f = facing(profile[first], profile[first + 1], angle)
  const g = facing(profile[second], profile[second + 1], angle)
  const normal = unit(mix(f.normal, g.normal, centered - first), f.normal)
  const blended = mix(f.up, g.up, centered - first)
  const side = unit(cross(blended, normal), unit(cross(f.up, f.normal), [1, 0, 0]))
  return { position, normal, up: cross(normal, side) }
}

/** The spot of the surface closest to a point given in the piece's own coordinates. */
export function locateOnSurface(shape: Outline, [x, y, z]: Vec3): SurfaceSpot {
  const profile = closedProfile(shape.profile)
  let best: SurfaceSpot = { round: 0, angle: 0 }
  let bestDistance = Infinity
  for (let i = 0; i + 1 < profile.length; i++) {
    const from = profile[i]
    const to = profile[i + 1]
    let t = 0.5
    let angle = 0
    // The angle depends on the section, and the section on the height: settle both together.
    for (let pass = 0; pass < 3; pass++) {
      const a = Math.max(from.a + (to.a - from.a) * t, 1e-6)
      const b = Math.max(from.b + (to.b - from.b) * t, 1e-6)
      angle = Math.atan2(z / b, x / a)
      const p = at(from, angle)
      const q = at(to, angle)
      const d: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
      const length2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
      t = length2 < 1e-12 ? 0 : ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / length2
      t = Math.min(1, Math.max(0, t))
    }
    const s = mix(at(from, angle), at(to, angle), t)
    const distance = Math.hypot(s[0] - x, s[1] - y, s[2] - z)
    if (distance < bestDistance) {
      bestDistance = distance
      best = { round: i + t, angle }
    }
  }
  return best
}
