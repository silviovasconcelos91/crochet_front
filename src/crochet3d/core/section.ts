/** Half-thickness of a flattened piece, and of a pinched opening, in stitch widths. */
const FLAT = 0.45
const PINCHED = 0.3
const PINCH_ROUNDS = 3

export interface Section {
  /** Half-axes: `a` along x, `b` along z. */
  a: number
  b: number
}

/** Ramanujan's approximation. */
function perimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

/** The ellipse of half-thickness `b` that goes around as far as a circle of radius `r`. */
function ellipse(r: number, b: number): Section {
  if (b >= r) return { a: r, b: r }
  const target = 2 * Math.PI * r
  let low = r
  let high = (Math.PI / 2) * r
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2
    if (perimeter(middle, b) < target) low = middle
    else high = middle
  }
  return { a: (low + high) / 2, b }
}

export function sectionsFor(radii: number[], options: { flattened: boolean; pinched: boolean }): Section[] {
  const last = radii.length - 1
  const reach = Math.min(PINCH_ROUNDS, Math.floor(last / 2))
  return radii.map((r, i) => {
    let b = options.flattened ? Math.min(r, FLAT) : r
    if (options.pinched && i > last - reach) {
      const t = (i - (last - reach)) / reach
      b += (Math.min(b, PINCHED) - b) * t * t * (3 - 2 * t)
    }
    return ellipse(r, b)
  })
}

/** Turns a share of the way around (0 to 1) into an ellipse angle, so stitches are evenly spaced. */
export function evenAngles({ a, b }: Section): (share: number) => number {
  if (Math.abs(a - b) < 1e-6) return (share) => share * 2 * Math.PI
  const samples = 128
  const step = (2 * Math.PI) / samples
  const travelled = [0]
  for (let i = 0; i < samples; i++) {
    const middle = (i + 0.5) * step
    travelled.push(travelled[i] + Math.hypot(a * Math.sin(middle), b * Math.cos(middle)) * step)
  }
  return (share) => {
    const target = Math.min(Math.max(share, 0), 1) * travelled[samples]
    let low = 0
    let high = samples
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (travelled[middle] <= target) low = middle
      else high = middle
    }
    const span = travelled[high] - travelled[low] || 1
    return (low + (target - travelled[low]) / span) * step
  }
}
