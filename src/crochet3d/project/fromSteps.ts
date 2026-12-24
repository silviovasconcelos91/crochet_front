import { stepSource, type StepRow } from '../steps'
import type { Model3d, PieceSettings, Project } from './project'

/** Assemble le texte des étapes et leurs réglages 3D. */
export function toProject(steps: { title: string; rows: StepRow[] }[], model: Model3d): Project {
  return {
    stitchWidthMm: model.stitchWidthMm,
    eyes: model.eyes,
    pieces: steps.map((step, i) => ({ ...model.pieces[i], name: step.title.trim(), source: stepSource(step.rows) })),
  }
}

export const settingsOf = ({ id, color, stuffed, flattened, pinched, copies }: PieceSettings): PieceSettings => ({
  id,
  color,
  stuffed,
  flattened,
  pinched,
  copies,
})
