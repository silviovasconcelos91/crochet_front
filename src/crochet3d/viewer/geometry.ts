import {
  CapsuleGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, LatheGeometry, TubeGeometry, Vector2, Vector3,
  type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { closedProfile } from '../core/surface'
import type { ProfilePoint } from '../core/types'

const SEGMENTS = 48

/** A surface around the outline, moved inwards by `inset`. */
function sectionGeometry(profile: ProfilePoint[], inset: number): BufferGeometry {
  const geometry = new LatheGeometry(profile.map((p) => new Vector2(1, p.y)), SEGMENTS)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const { a, b } = profile[i % profile.length]
    position.setX(i, position.getX(i) * Math.max(0, a - inset))
    position.setZ(i, position.getZ(i) * Math.max(0, b - inset))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Smooth closed skin of a piece, used to grab it and to drop others on it. */
export const skinGeometry = (profile: ProfilePoint[]) => sectionGeometry(closedProfile(profile), 0)

/** One stitch: a « V » filling a 1 × 1 cell, facing +z, opening towards +y. */
export function stitchGeometry(detailed: boolean): BufferGeometry {
  const leg = (side: 1 | -1) => {
    const g = new CapsuleGeometry(0.265, 0.82, detailed ? 3 : 1, detailed ? 8 : 5)
    g.rotateX(0.16)
    g.rotateZ(-side * 0.42)
    g.translate(side * 0.235, 0.04, 0)
    return g
  }
  return mergeGeometries([leg(1), leg(-1)])
}

/** Dark lining just under the stitches, so gaps do not show the far side. */
export function liningGeometry(profile: ProfilePoint[], roundColors: string[]): BufferGeometry {
  const geometry = sectionGeometry(profile, 0.12)
  const colors: number[] = []
  const color = new Color()
  for (let s = 0; s <= SEGMENTS; s++) {
    profile.forEach((_, i) => {
      color.set(roundColors[Math.min(Math.max(0, i - 1), roundColors.length - 1)]).multiplyScalar(0.4)
      colors.push(color.r, color.g, color.b)
    })
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

/** A thin line around the piece along one edge of a round, just in front of the stitches. Null around a mere point. */
export function edgeGeometry(profile: ProfilePoint[], index: number): BufferGeometry | null {
  const { r, a, b, y } = profile[index]
  if (r < 0.2) return null
  const before = profile[Math.max(0, index - 1)]
  const after = profile[Math.min(profile.length - 1, index + 1)]
  const length = Math.hypot(after.r - before.r, after.y - before.y) || 1
  const outwards = (0.42 * (after.y - before.y)) / length
  const upwards = (-0.42 * (after.r - before.r)) / length
  const points = Array.from({ length: SEGMENTS }, (_, i) => {
    const angle = (i / SEGMENTS) * 2 * Math.PI
    return new Vector3(Math.max(0.05, a + outwards) * Math.cos(angle), y + upwards, Math.max(0.05, b + outwards) * Math.sin(angle))
  })
  return new TubeGeometry(new CatmullRomCurve3(points, true), SEGMENTS * 2, 0.07, 6, true)
}
