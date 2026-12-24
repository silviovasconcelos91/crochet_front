import type { Vec3 } from './types'

// Sans three.js : ce module fait partie du chargement initial.

export type Quat = [number, number, number, number]

/** A spot on another copy. */
export interface Anchor {
  /** Copy that carries this one. */
  parent: string
  /** Distance in rounds from the start of the parent, or from its end when `fromEnd`. */
  round: number
  fromEnd: boolean
  /** Around the parent; π/2 is its front. */
  angle: number
}

export interface Placement extends Omit<Anchor, 'parent'> {
  /** null = standing free. */
  parent: string | null
  /** How deep it sits in its parent, in stitch widths. null = chosen automatically. */
  sink: number | null
  /** Center of a free copy. null = never placed: lined up next to the others. */
  position: Vec3 | null
  /** For a free copy: x of the plane its reflection is taken from. */
  mirrorX: number
  /** Relative to the parent surface when attached, absolute otherwise. */
  rotation: Quat
}

export interface AssemblyEye extends Anchor {
  id: string
  mirrorOf: string | null
}

export const FREE: Placement = {
  parent: null,
  round: 0,
  fromEnd: false,
  angle: 0,
  sink: null,
  position: null,
  mirrorX: 0,
  rotation: [0, 0, 0, 1],
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export function mirrorPlacement(p: Placement): Placement {
  const [x, y, z, w] = p.rotation
  return {
    ...p,
    angle: wrap(Math.PI - p.angle),
    position: p.position && [2 * p.mirrorX - p.position[0], p.position[1], p.position[2]],
    rotation: [x, y && -y, z && -z, w],
  }
}

type Linked = { id: string; mirrorOf: string | null }
type PlacedLink = Linked & { placement: Placement }

/** The copy a mirrored one follows. Ignores broken links, and links to a copy that is itself a reflection. */
export function sourceOf<T extends Linked>(items: T[], item: T): T | null {
  if (!item.mirrorOf || item.mirrorOf === item.id) return null
  const source = items.find((i) => i.id === item.mirrorOf)
  return source && !source.mirrorOf ? source : null
}

export function twinOf<T extends Linked>(items: T[], id: string): T | null {
  const item = items.find((i) => i.id === id)
  if (!item) return null
  return sourceOf(items, item) ?? items.find((i) => i.id !== id && sourceOf(items, i) === item) ?? null
}

/** Where the reflection of something on `parent` goes: on the other side of the pair, if there is one. */
export const reflectedParent = <T extends Linked>(copies: T[], parent: string | null) =>
  parent && (twinOf(copies, parent)?.id ?? parent)

/** The placement actually in force: a reflection follows its source, but keeps its own parent. */
export function effectivePlacement(copies: PlacedLink[], id: string): Placement {
  const copy = copies.find((c) => c.id === id)
  if (!copy) return FREE
  const source = sourceOf(copies, copy)
  if (!source) return copy.placement
  const mirrored = mirrorPlacement(source.placement)
  if (!mirrored.parent) return mirrored
  const own = copy.placement.parent
  const parent = own && copies.some((c) => c.id === own) ? own : reflectedParent(copies, mirrored.parent)
  return { ...mirrored, parent }
}

/** The spot an eye really sits on. */
export function effectiveAnchor(eyes: AssemblyEye[], eye: AssemblyEye): Anchor {
  const source = sourceOf(eyes, eye) ?? eye
  return {
    parent: eye.parent,
    round: source.round,
    fromEnd: source.fromEnd,
    angle: source === eye ? eye.angle : wrap(Math.PI - source.angle),
  }
}

/** Copies that `id` must not be attached to: itself, its reflection, and everything they carry. */
export function carriedBy(copies: PlacedLink[], id: string): Set<string> {
  const carried = new Set([id])
  const twin = twinOf(copies, id)
  if (twin) carried.add(twin.id)
  for (let grew = true; grew; ) {
    grew = false
    for (const c of copies) {
      const parent = effectivePlacement(copies, c.id).parent
      if (parent && carried.has(parent) && !carried.has(c.id)) {
        carried.add(c.id)
        grew = true
      }
    }
  }
  return carried
}
