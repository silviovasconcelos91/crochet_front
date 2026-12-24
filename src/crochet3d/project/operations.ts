import {
  effectiveAnchor,
  effectivePlacement,
  FREE,
  mirrorPlacement,
  reflectedParent,
  sourceOf,
  twinOf,
  type Anchor,
  type Placement,
} from '../core/placement'
import { createCopy, DEFAULT_EYE_MM, MAX_COPIES, newId, type Copy, type Eye, type Piece, type Project } from './project'

export interface NamedCopy extends Copy {
  pieceId: string
  label: string
}

const EYE_ANGLE = 0.38

export function allCopies(project: Project): NamedCopy[] {
  return project.pieces.flatMap((piece) =>
    piece.copies.map((copy, i) => ({
      ...copy,
      pieceId: piece.id,
      label: (piece.name || 'Sans nom') + (piece.copies.length > 1 ? ` n° ${i + 1}` : ''),
    })),
  )
}

export const mapCopies = (project: Project, change: (copy: Copy) => Copy): Project => ({
  ...project,
  // Pieces keep their identity when nothing changes in them.
  pieces: project.pieces.map((piece) => {
    const copies = piece.copies.map(change)
    return copies.every((c, i) => c === piece.copies[i]) ? piece : { ...piece, copies }
  }),
})

export const changePiece = (project: Project, id: string, patch: Partial<Piece>): Project => ({
  ...project,
  pieces: project.pieces.map((p) => (p.id === id ? { ...p, ...patch } : p)),
})

/** Drops copies: the other half of each pair stays where it is, what they carried is freed, their eyes go. */
function dropCopies(project: Project, ids: Set<string>): Project {
  const copies = allCopies(project)
  const isLoose = (id: string) => {
    const { parent } = effectivePlacement(copies, id)
    return parent !== null && ids.has(parent)
  }
  const next = mapCopies(project, (copy) => {
    const source = sourceOf(copies, copy)
    const breaks = source !== null && (ids.has(source.id) || isLoose(source.id) || isLoose(copy.id))
    if (!breaks && !isLoose(copy.id)) return copy
    const placement = isLoose(copy.id) ? FREE : effectivePlacement(copies, copy.id)
    return { ...copy, placement, mirrorOf: breaks ? null : copy.mirrorOf }
  })
  const goes = (eye: Eye) => ids.has(eye.parent)
  return {
    ...next,
    pieces: next.pieces.map((p) =>
      p.copies.some((c) => ids.has(c.id)) ? { ...p, copies: p.copies.filter((c) => !ids.has(c.id)) } : p,
    ),
    eyes: next.eyes
      .filter((e) => !goes(e))
      .map((e) => {
        const source = sourceOf(project.eyes, e)
        return source && goes(source) ? { ...e, ...effectiveAnchor(project.eyes, e), mirrorOf: null } : e
      }),
  }
}

export function removePiece(project: Project, id: string): Project {
  const piece = project.pieces.find((p) => p.id === id)
  if (!piece || project.pieces.length === 1) return project
  const next = dropCopies(project, new Set(piece.copies.map((c) => c.id)))
  return { ...next, pieces: next.pieces.filter((p) => p.id !== id) }
}

export function setCopies(project: Project, pieceId: string, count: number): Project {
  const piece = project.pieces.find((p) => p.id === pieceId)
  if (!piece || !Number.isInteger(count) || count < 1 || count > MAX_COPIES) return project
  if (count < piece.copies.length) return dropCopies(project, new Set(piece.copies.slice(count).map((c) => c.id)))
  const added = Array.from({ length: count - piece.copies.length }, () => createCopy())
  return changePiece(project, pieceId, { copies: [...piece.copies, ...added] })
}

export function removeCopy(project: Project, id: string): Project {
  const piece = project.pieces.find((p) => p.copies.some((c) => c.id === id))
  return !piece || piece.copies.length === 1 ? project : dropCopies(project, new Set([id]))
}

export function makeMirror(project: Project, id: string): Project {
  const piece = project.pieces.find((p) => p.copies.some((c) => c.id === id))
  const copies = allCopies(project)
  if (!piece || twinOf(copies, id)) return project
  const carriers = new Set([
    ...copies.map((c) => effectivePlacement(copies, c.id).parent),
    ...project.eyes.map((e) => e.parent),
  ])
  const spare = piece.copies.find(
    (c) => c.id !== id && !c.placement.parent && !carriers.has(c.id) && !twinOf(copies, c.id),
  )
  if (!spare && piece.copies.length >= MAX_COPIES) return project
  const parent = reflectedParent(copies, effectivePlacement(copies, id).parent)
  const reflection = { ...(spare ?? createCopy()), placement: { ...FREE, parent }, mirrorOf: id }
  return changePiece(project, piece.id, {
    copies: spare ? piece.copies.map((c) => (c === spare ? reflection : c)) : [...piece.copies, reflection],
  })
}

export function unlinkMirror(project: Project, id: string): Project {
  const copies = allCopies(project)
  const twin = twinOf(copies, id)
  if (!twin) return project
  return mapCopies(project, (copy) =>
    (copy.id === id || copy.id === twin.id) && copy.mirrorOf
      ? { ...copy, mirrorOf: null, placement: effectivePlacement(copies, copy.id) }
      : copy,
  )
}

/** Placing one half of a pair places the other one symmetrically. */
export function setPlacement(project: Project, id: string, placement: Placement): Project {
  const copies = allCopies(project)
  const twin = twinOf(copies, id)
  const isReflection = twin !== null && sourceOf(copies, copies.find((c) => c.id === id)!) !== null
  const twinParent =
    twin && placement.parent && placement.parent === effectivePlacement(copies, id).parent
      ? effectivePlacement(copies, twin.id).parent // Same parent as before: the other half keeps its own.
      : reflectedParent(copies, placement.parent)
  return mapCopies(project, (copy) => {
    if (copy.id === id) return { ...copy, placement: isReflection ? { ...FREE, parent: placement.parent } : placement }
    if (copy.id !== twin?.id) return copy
    return { ...copy, placement: isReflection ? { ...mirrorPlacement(placement), parent: twinParent } : { ...FREE, parent: twinParent } }
  })
}

export function addEyes(project: Project, parent: string, round: number): Project {
  const eye: Eye = {
    id: newId(),
    parent,
    round,
    fromEnd: false,
    angle: Math.PI / 2 - EYE_ANGLE,
    diameterMm: DEFAULT_EYE_MM,
    mirrorOf: null,
  }
  return { ...project, eyes: [...project.eyes, eye, { ...eye, id: newId(), mirrorOf: eye.id }] }
}

export function eyeAnchor(project: Project, id: string): Anchor | null {
  const eye = project.eyes.find((e) => e.id === id)
  return eye ? effectiveAnchor(project.eyes, eye) : null
}

export function setEyeAnchor(project: Project, id: string, { parent, round, fromEnd, angle }: Anchor): Project {
  const eye = project.eyes.find((e) => e.id === id)
  if (!eye) return project
  const twin = twinOf(project.eyes, id)
  const isReflection = sourceOf(project.eyes, eye) !== null
  const reflected = mirrorPlacement({ ...FREE, angle }).angle
  // Unlike pieces, a pair of eyes moves together onto the same piece, unless each already has its own.
  const areApart = twin !== null && twin.parent !== eye.parent
  let twinParent = parent
  if (areApart) twinParent = parent === eye.parent ? twin.parent : (reflectedParent(allCopies(project), parent) ?? parent)
  return {
    ...project,
    eyes: project.eyes.map((e) => {
      if (e.id === id) return isReflection ? { ...e, parent } : { ...e, parent, round, fromEnd, angle }
      if (e.id !== twin?.id) return e
      return isReflection ? { ...e, parent: twinParent, round, fromEnd, angle: reflected } : { ...e, parent: twinParent }
    }),
  }
}

export function setEyeDiameter(project: Project, id: string, diameterMm: number): Project {
  const twin = twinOf(project.eyes, id)
  return { ...project, eyes: project.eyes.map((e) => (e.id === id || e.id === twin?.id ? { ...e, diameterMm } : e)) }
}

export function removeEye(project: Project, id: string): Project {
  return {
    ...project,
    eyes: project.eyes
      .filter((e) => e.id !== id)
      .map((e) => (e.mirrorOf === id ? { ...e, ...eyeAnchor(project, e.id), mirrorOf: null } : e)),
  }
}
