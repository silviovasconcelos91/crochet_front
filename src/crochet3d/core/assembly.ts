import { Box3, Matrix4, Quaternion, Vector3 } from 'three'
import { locateOnSurface, surfaceAt, surfaceEnd } from './surface'
import { effectiveAnchor, effectivePlacement, FREE, type Anchor, type AssemblyEye, type Placement, type Quat } from './placement'
import type { Shape } from './types'

export interface AssemblyCopy {
  id: string
  shape: Shape
  placement: Placement
  /** Left/right reflection of another copy: its own placement is then ignored. */
  mirrorOf: string | null
}

export interface AssemblyInput {
  copies: AssemblyCopy[]
  eyes: AssemblyEye[]
}

export interface PlacedCopy {
  position: Vector3
  quaternion: Quaternion
  shape: Shape
  parent: string | null
  /** Depth in its parent actually used. */
  sink: number
}

export interface PlacedEye {
  position: Vector3
  quaternion: Quaternion
}

export interface Assembly {
  copies: Map<string, PlacedCopy>
  eyes: Map<string, PlacedEye>
  /** Copies and eyes whose round no longer exists on their parent. */
  lost: string[]
}

/** At this angle, a copy sitting on the end of another one faces the same way. */
const END_ANGLE = -Math.PI / 2
const ROW_GAP = 4

const finalY = (shape: Shape) => shape.profile.at(-1)?.y ?? 0

/** Where an anchor falls on its parent, in the parent's coordinates. */
function anchorOn(shape: Shape, { round, fromEnd, angle }: Omit<Anchor, 'parent'>) {
  const lastRound = Math.max(0, shape.profile.length - 1)
  const isLost = !fromEnd && lastRound > 0 && round > lastRound + 0.001
  const u = fromEnd ? surfaceEnd(shape) - round : Math.min(round, lastRound)
  const spot = surfaceAt(shape, u, angle)
  const normal = new Vector3(...spot.normal)
  const up = new Vector3(...spot.up)
  // The copy's own axis (+y, towards its opening) points into the parent.
  const inward = normal.clone().negate()
  const side = new Vector3().crossVectors(inward, up)
  return {
    isLost,
    point: new Vector3(...spot.position),
    normal,
    rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, inward, up)),
  }
}

/** Deep enough that the opening meets the surface all around. */
function automaticSink(shape: Shape, parent: Shape, placement: Placement): number {
  const opening = shape.profile.at(-1)
  if (!opening) return 0
  if (placement.fromEnd) {
    const hole = parent.profile.at(-1)?.r ?? 0
    if (opening.r > 1e-6) return 0.3
    const radius = shape.width / 2
    const reach = Math.min(hole, radius)
    return radius - Math.sqrt(radius * radius - reach * reach) + 0.4
  }
  if (opening.r <= 1e-6) return Math.min(1.5, shape.height * 0.1)
  const parentRadius = Math.max(parent.width / 2, 1)
  return Math.min(opening.a, (opening.a * opening.a) / (2 * parentRadius)) + 0.2
}

export function resolveAssembly({ copies, eyes }: AssemblyInput): Assembly {
  const byId = new Map(copies.map((c) => [c.id, c]))
  const placed = new Map<string, PlacedCopy>()
  const lost: string[] = []
  const parentOf = (id: string) => {
    const parent = effectivePlacement(copies, id).parent
    return parent && byId.has(parent) ? parent : null
  }
  /** Follows parents up; a loop counts as free. */
  const loops = (id: string) => {
    const seen = new Set<string>()
    for (let current: string | null = id; current; current = parentOf(current)) {
      if (seen.has(current)) return true
      seen.add(current)
    }
    return false
  }

  const placeFree = (copy: AssemblyCopy, center: Vector3, rotation: Quat) => {
    const quaternion = new Quaternion(...rotation).normalize()
    const offset = new Vector3(0, copy.shape.height / 2, 0).applyQuaternion(quaternion)
    placed.set(copy.id, { position: center.sub(offset), quaternion, shape: copy.shape, parent: null, sink: 0 })
  }

  const placeCarried = () => {
    for (let grew = true; grew; ) {
      grew = false
      for (const copy of copies) {
        if (placed.has(copy.id)) continue
        const parentId = parentOf(copy.id)
        const parent = parentId && placed.get(parentId)
        if (!parent) continue
        const placement = effectivePlacement(copies, copy.id)
        const anchor = anchorOn(parent.shape, placement)
        if (anchor.isLost) lost.push(copy.id)
        const quaternion = parent.quaternion
          .clone()
          .multiply(anchor.rotation)
          .multiply(new Quaternion(...placement.rotation).normalize())
        const sink = placement.sink ?? automaticSink(copy.shape, parent.shape, placement)
        const position = anchor.point
          .addScaledVector(anchor.normal, -sink)
          .applyQuaternion(parent.quaternion)
          .add(parent.position)
          .sub(new Vector3(0, finalY(copy.shape), 0).applyQuaternion(quaternion))
        placed.set(copy.id, { position, quaternion, shape: copy.shape, parent: parentId, sink })
        grew = true
      }
    }
  }

  const waiting: AssemblyCopy[] = []
  for (const copy of copies) {
    const placement = effectivePlacement(copies, copy.id)
    if (parentOf(copy.id) && !loops(copy.id)) continue
    if (placement.position && !placement.parent) placeFree(copy, new Vector3(...placement.position), placement.rotation)
    else waiting.push(copy)
  }
  placeCarried()
  for (const copy of waiting) {
    const box = assemblyBounds({ copies: placed })
    const x = box.isEmpty() ? 0 : box.max.x + ROW_GAP + copy.shape.width / 2
    const { parent, rotation } = effectivePlacement(copies, copy.id)
    placeFree(copy, new Vector3(x, copy.shape.height / 2, 0), parent ? FREE.rotation : rotation)
    placeCarried()
  }

  const placedEyes = new Map<string, PlacedEye>()
  for (const eye of eyes) {
    const spot = effectiveAnchor(eyes, eye)
    const parent = placed.get(spot.parent)
    if (!parent) continue
    const anchor = anchorOn(parent.shape, spot)
    if (anchor.isLost) lost.push(eye.id)
    placedEyes.set(eye.id, {
      position: anchor.point.applyQuaternion(parent.quaternion).add(parent.position),
      quaternion: parent.quaternion.clone().multiply(anchor.rotation),
    })
  }
  return { copies: placed, eyes: placedEyes, lost }
}

export function assemblyBounds({ copies }: Pick<Assembly, 'copies'>): Box3 {
  const box = new Box3()
  const point = new Vector3()
  for (const { shape, position, quaternion } of copies.values()) {
    for (const p of shape.profile) {
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6
        point.set(p.a * Math.cos(angle), p.y, p.b * Math.sin(angle))
        box.expandByPoint(point.applyQuaternion(quaternion).add(position))
      }
    }
  }
  return box
}

/** The anchor under a world point of a copy. Close to its end, it holds on to the very end. */
export function snapAnchor(assembly: Assembly, parentId: string, point: Vector3): Anchor {
  const parent = assembly.copies.get(parentId)!
  const local = point.clone().sub(parent.position).applyQuaternion(parent.quaternion.clone().invert())
  const { round, angle } = locateOnSurface(parent.shape, local.toArray())
  const end = surfaceEnd(parent.shape)
  if (end > 0 && round > end - 1) return { parent: parentId, round: 0, fromEnd: true, angle: END_ANGLE }
  return { parent: parentId, round, fromEnd: false, angle }
}

export function snapPlacement(assembly: Assembly, parentId: string, point: Vector3, current: Placement): Placement {
  return {
    ...snapAnchor(assembly, parentId, point),
    sink: current.sink,
    position: null,
    mirrorX: current.mirrorX,
    // Coming from free space, the opening lands flat on the surface.
    rotation: current.parent ? current.rotation : FREE.rotation,
  }
}

/** The same placement, turned so that the copy ends up with this world orientation. */
export function placementFromWorld(assembly: Assembly, placement: Placement, wanted: Quaternion): Placement {
  const base = new Quaternion()
  const parent = placement.parent && assembly.copies.get(placement.parent)
  if (parent) base.copy(parent.quaternion).multiply(anchorOn(parent.shape, placement).rotation)
  return { ...placement, rotation: base.invert().multiply(wanted).normalize().toArray() as Quat }
}

/** World center of a copy, as used by free placements. */
export function centerOf({ position, quaternion, shape }: PlacedCopy): Vector3 {
  return new Vector3(0, shape.height / 2, 0).applyQuaternion(quaternion).add(position)
}

/** Frees a copy without moving it. Its reflection stays symmetric about what carried them. */
export function detach(assembly: Assembly, id: string, current: Placement): Placement {
  const copy = assembly.copies.get(id)
  if (!copy) return FREE
  let root = copy
  for (let parent = copy.parent; parent; parent = root.parent) root = assembly.copies.get(parent)!
  return {
    ...FREE,
    position: centerOf(copy).toArray(),
    rotation: copy.quaternion.toArray() as Quat,
    mirrorX: root === copy ? current.mirrorX : centerOf(root).x,
  }
}

/** World point where an attached copy or an eye meets its parent. */
export function anchorPoint(assembly: Assembly, anchor: Anchor): Vector3 | null {
  const parent = assembly.copies.get(anchor.parent)
  return parent ? anchorOn(parent.shape, anchor).point.applyQuaternion(parent.quaternion).add(parent.position) : null
}
