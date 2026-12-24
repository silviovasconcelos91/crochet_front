import type { UseFormReturn } from 'react-hook-form'
import { settingsOf, toProject } from '../../crochet3d/project/fromSteps'
import type { Project } from '../../crochet3d/project/project'
import { modelOf, type PatternFormValues } from './formModel'

type Form = UseFormReturn<PatternFormValues>

export function projectOf(form: Form): Project {
  const values = form.getValues()
  return toProject(values.steps, modelOf(values))
}

/** Remet dans le formulaire les réglages d'un ouvrage modifié. Les pièces sont retrouvées par identifiant. */
export function applyProject(form: Form, project: Project): void {
  const options = { shouldDirty: true }
  form.getValues('steps').forEach((step, i) => {
    const piece = project.pieces.find((p) => p.id === step.piece.id)
    if (piece) form.setValue(`steps.${i}.piece`, settingsOf(piece), options)
  })
  form.setValue('eyes', project.eyes, options)
  form.setValue('stitchWidthMm', project.stitchWidthMm, options)
}
