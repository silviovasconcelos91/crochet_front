import { centerOf, detach, type Assembly } from '../core/assembly'
import { effectivePlacement, sourceOf, twinOf } from '../core/placement'
import { allCopies, mapCopies, setPlacement } from './operations'
import type { Project } from './project'

/** Gives never-placed copies the spot they are shown at, so that they stay there whatever moves next. */
export function pinFree(project: Project, assembly: Assembly): Project {
  const copies = allCopies(project)
  return mapCopies(project, (copy) => {
    const { parent, position } = copy.placement
    if (parent || position || sourceOf(copies, copy) || !assembly.copies.has(copy.id)) return copy
    return { ...copy, placement: detach(assembly, copy.id, copy.placement) }
  })
}

/** Moves a copy off the mirror plane, so that its future reflection does not land inside it. */
export function spreadForMirror(project: Project, id: string, assembly: Assembly): Project {
  const copy = assembly.copies.get(id)
  if (!copy || twinOf(allCopies(project), id)) return project
  const placement = effectivePlacement(allCopies(project), id)
  if (!placement.parent) {
    const { x } = centerOf(copy)
    const { width } = copy.shape
    if (Math.abs(x - placement.mirrorX) >= width / 2) return project
    return setPlacement(project, id, { ...placement, mirrorX: x + width / 2 + 1 })
  }
  const parent = assembly.copies.get(placement.parent)?.shape
  if (!parent || placement.fromEnd) return project
  const radius = parent.profile[Math.min(Math.round(placement.round), parent.profile.length - 1)]?.a ?? 0
  const reach = Math.max(copy.shape.profile.at(-1)?.a ?? 0, copy.shape.width * 0.3) + 0.3
  if (Math.abs(Math.cos(placement.angle)) * radius >= reach) return project
  const angle = reach < radius ? Math.acos(reach / radius) : 0
  return setPlacement(project, id, { ...placement, angle: Math.sin(placement.angle) < 0 ? -angle : angle })
}
