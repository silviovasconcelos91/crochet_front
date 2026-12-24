import { useMemo, useState } from 'react'
import type { Pattern } from '../../api/types'
import { Button } from '../../components/Button'
import { LazyWholeViewer } from '../../components/view3d/LazyAssembly'
import { LazyPieceViewer } from '../../components/view3d/LazyPieceViewer'
import { View3dFrame } from '../../components/view3d/View3dFrame'
import { toProject } from '../../crochet3d/project/fromSteps'
import { isUnknownModel, readModel } from '../../crochet3d/project/project'
import { analyzeStep, undrawnRows } from '../../crochet3d/steps'

/** Choix « Tout l'ouvrage » de la liste des étapes. */
const WHOLE = -1

/** Aperçu 3D en lecture seule : l'étape en cours, son rang encadré. */
export function Preview3d({ pattern }: { pattern: Pattern }) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        Voir en 3D
      </Button>
    )
  }
  return <OpenPreview pattern={pattern} onClose={() => setOpen(false)} />
}

function OpenPreview({ pattern, onClose }: { pattern: Pattern; onClose: () => void }) {
  const { steps, progress } = pattern
  const current = progress?.stepIndex ?? 0
  // Le choix manuel ne vaut que pour l'étape où il a été fait : avancer ramène à l'étape en cours.
  const [choice, setChoice] = useState<{ step: number; during: number } | null>(null)
  const picked = Math.min(choice?.during === current ? choice.step : current, steps.length - 1)
  const { model3d } = pattern
  const model = useMemo(() => readModel(model3d, steps.length), [model3d, steps.length])
  const hasWhole = Boolean(model3d) && !isUnknownModel(model3d)
  const isWhole = hasWhole && picked === WHOLE
  const shown = Math.max(0, picked)
  const project = useMemo(() => (isWhole ? toProject(steps, model) : null), [isWhole, steps, model])
  const piece = model.pieces[shown]
  const rows = steps[shown].rows
  const step = useMemo(() => analyzeStep(rows, piece), [rows, piece])
  const undrawn = undrawnRows(step)
  const isEmpty = step.analysis.shape.stitches.length === 0
  const activeLine = progress?.status === 'IN_PROGRESS' && progress.stepIndex === shown ? progress.rowIndex + 1 : null

  return (
    <section aria-label="Aperçu 3D" className="preview-3d sticky top-14 z-20 -mx-4 border-b border-stone-200 bg-stone-50 px-4 pb-2">
      <div className="flex items-center gap-2 py-2">
        <select
          aria-label="Étape affichée"
          value={isWhole ? WHOLE : shown}
          onChange={(event) => setChoice({ step: Number(event.target.value), during: current })}
          className="min-h-11 min-w-0 flex-1 truncate rounded-xl bg-white px-3 text-base ring-1 ring-stone-300"
        >
          {steps.map((s, i) => (
            <option key={i} value={i}>
              {s.title}
            </option>
          ))}
          {hasWhole && <option value={WHOLE}>Tout l’ouvrage</option>}
        </select>
        <Button variant="secondary" onClick={onClose}>
          Masquer la 3D
        </Button>
      </div>
      {project ? (
        <View3dFrame key="whole" className="h-[32dvh] rounded-2xl">
          <LazyWholeViewer project={project} />
        </View3dFrame>
      ) : isEmpty ? (
        <p className="py-3 text-center text-stone-600">Rien à dessiner dans cette étape.</p>
      ) : (
        <View3dFrame className="h-[32dvh] rounded-2xl">
          <LazyPieceViewer analysis={step.analysis} baseColor={piece.color} activeLine={activeLine} viewKey={String(shown)} scrollable />
        </View3dFrame>
      )}
      {!project && !isEmpty && undrawn.length > 0 && (
        <p className="pt-1 text-sm text-stone-600">
          Rang{undrawn.length > 1 ? 's' : ''} non dessiné{undrawn.length > 1 ? 's' : ''} : {undrawn.map((i) => rows[i].number).join(', ')}
        </p>
      )}
    </section>
  )
}
