import type { Pattern, PatternInput, Visibility } from '../../api/types'
import {
  createSettings,
  DEFAULT_STITCH_WIDTH_MM,
  isUnknownModel,
  readModel,
  writeModel,
  type Eye,
  type Model3d,
  type PieceSettings,
} from '../../crochet3d/project/project'

export interface RowValues {
  number: string
  value: string
}

export interface StepValues {
  title: string
  rows: RowValues[]
  /** Réglages 3D : ils suivent l'étape quand on la déplace. */
  piece: PieceSettings
}

export interface PatternFormValues {
  title: string
  description: string
  hookSizeMm: string
  yarn: string
  sourceUrl: string
  imageUrl: string
  visibility: Visibility
  steps: StepValues[]
  eyes: Eye[]
  stitchWidthMm: number
  /** Réglages 3D d'une version plus récente de l'appli : renvoyés tels quels si on n'y touche pas. */
  unknownModel: string | null
}

export const emptyRow = (number = ''): RowValues => ({ number, value: '' })
export const emptyStep = (): StepValues => ({ title: '', rows: [emptyRow()], piece: createSettings() })
export const emptyForm = (): PatternFormValues => ({
  title: '',
  description: '',
  hookSizeMm: '',
  yarn: '',
  sourceUrl: '',
  imageUrl: '',
  visibility: 'PRIVATE',
  steps: [emptyStep()],
  eyes: [],
  stitchWidthMm: DEFAULT_STITCH_WIDTH_MM,
  unknownModel: null,
})

export const modelOf = ({ stitchWidthMm, eyes, steps }: PatternFormValues): Model3d => ({
  stitchWidthMm,
  eyes,
  pieces: steps.map((step) => step.piece),
})

/** Un brouillon d'une version précédente n'a pas de réglages 3D. */
export function completeDraft(draft: Partial<PatternFormValues>, defaults: PatternFormValues): PatternFormValues {
  const steps = draft.steps?.length ? draft.steps : defaults.steps
  return { ...defaults, ...draft, steps: steps.map((step, i) => ({ ...step, piece: step.piece ?? defaults.steps[i]?.piece ?? createSettings() })) }
}

export function toFormValues(pattern: Pattern): PatternFormValues {
  const model = readModel(pattern.model3d, pattern.steps.length)
  return {
    title: pattern.title,
    description: pattern.description ?? '',
    hookSizeMm: pattern.hookSizeMm === null ? '' : String(pattern.hookSizeMm).replace('.', ','),
    yarn: pattern.yarn ?? '',
    sourceUrl: pattern.sourceUrl ?? '',
    imageUrl: pattern.imageUrl ?? '',
    visibility: pattern.visibility,
    steps: pattern.steps.map((step, i) => ({
      title: step.title,
      rows: step.rows.map((row) => ({ number: row.number, value: row.value })),
      piece: model.pieces[i],
    })),
    eyes: model.eyes,
    stitchWidthMm: model.stitchWidthMm,
    unknownModel: isUnknownModel(pattern.model3d) ? (pattern.model3d ?? null) : null,
  }
}

const normalizeDecimal = (raw: string) => raw.trim().replace(',', '.')

export function parseHookSize(raw: string): number | null {
  const value = normalizeDecimal(raw)
  return value === '' ? null : Number(value)
}

export function validateHookSize(raw: string): true | string {
  const value = normalizeDecimal(raw)
  if (value === '') return true
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(value)) return 'Nombre positif, 2 décimales max (ex : 3,5)'
  if (Number(value) <= 0) return 'Doit être supérieur à 0'
  return true
}

const optional = (value: string): string | null => {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function toPatternInput(values: PatternFormValues): PatternInput {
  return {
    title: values.title.trim(),
    description: optional(values.description),
    hookSizeMm: parseHookSize(values.hookSizeMm),
    yarn: optional(values.yarn),
    sourceUrl: optional(values.sourceUrl),
    imageUrl: optional(values.imageUrl),
    // Toujours envoyée : omise, l'API repasserait le pattern en privé.
    visibility: values.visibility,
    // Toujours envoyés aussi : omis, l'API les effacerait.
    model3d: writeModel(modelOf(values)) ?? values.unknownModel,
    steps: values.steps.map((step) => ({
      title: step.title.trim(),
      rows: step.rows.map((row) => ({ number: row.number.trim(), value: row.value.trim() })),
    })),
  }
}
