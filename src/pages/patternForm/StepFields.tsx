import { useMemo, useState } from 'react'
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form'
import { Button } from '../../components/Button'
import { IconButton } from '../../components/IconButton'
import { TextField } from '../../components/TextField'
import { usedColors } from '../../crochet3d/core/palette'
import type { PieceSettings } from '../../crochet3d/project/project'
import { analyzeStep } from '../../crochet3d/steps'
import { nextRowNumber } from '../../lib/rowNumber'
import { maxChars, requiredText } from '../../lib/validation'
import { emptyRow, type PatternFormValues, type RowValues } from './formModel'
import { PieceSettingsFields } from './PieceSettingsFields'
import { RowInstructions } from './RowInstructions'
import { StepPreview } from './StepPreview'

interface StepFieldsProps {
  index: number
  count: number
  form: UseFormReturn<PatternFormValues>
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
  show3d: boolean
  onToggle3d: () => void
  onCopies: (count: number) => void
}

export function StepFields({ index, count, form, onMoveUp, onMoveDown, onRemove, show3d, onToggle3d, onCopies }: StepFieldsProps) {
  const { register, control, getValues, setValue, formState: { errors } } = form
  const rows = useFieldArray({ control, name: `steps.${index}.rows` })
  const stepErrors = errors.steps?.[index]
  const [open, setOpen] = useState(true)
  const isOpen = open || stepErrors !== undefined
  const n = index + 1

  // Comparées par contenu : react-hook-form peut rendre un nouveau tableau identique.
  const written = JSON.stringify(useWatch({ control, name: `steps.${index}.rows` }) ?? [])
  const [choosing, setChoosing] = useState(false)
  const [settled, setSettled] = useState(written)
  // Pendant le choix d'une couleur, « /rou » n'est pas encore un rang : la 3D garde son dernier état.
  if (!choosing && settled !== written) setSettled(written)
  const values = JSON.parse(written) as RowValues[]
  const piece = useWatch({ control, name: `steps.${index}.piece` })
  const { color, stuffed, flattened, pinched } = piece
  const step = useMemo(
    () => analyzeStep(JSON.parse(settled) as RowValues[], { stuffed, flattened, pinched }),
    [settled, stuffed, flattened, pinched],
  )
  const changePiece = (patch: Partial<PieceSettings>) =>
    setValue(`steps.${index}.piece`, { ...getValues(`steps.${index}.piece`), ...patch }, { shouldDirty: true })
  const colors = useMemo(
    () => usedColors((JSON.parse(settled) as RowValues[]).map((r) => r.value).join('\n'), color),
    [settled, color],
  )
  /** Colorations faites depuis la 3D, tant que le texte est resté celui qu'elles ont écrit. */
  const [history, setHistory] = useState<{ before: string; after: string }[]>([])
  const setRows = (next: RowValues[]) => setValue(`steps.${index}.rows`, next, { shouldDirty: true, shouldValidate: errors.steps !== undefined })
  const recolorRows = (next: RowValues[]) => {
    const written = JSON.stringify(getValues(`steps.${index}.rows`))
    setRows(next)
    setHistory([...(history.at(-1)?.after === written ? history : []), { before: written, after: JSON.stringify(next) }])
  }
  const undo = () => {
    const last = history.at(-1)
    if (!last) return
    setRows(JSON.parse(last.before) as RowValues[])
    setHistory(history.slice(0, -1))
  }
  const [activeRow, setActiveRow] = useState<number | null>(null)

  const addRow = () => {
    const last = getValues(`steps.${index}.rows.${rows.fields.length - 1}.number`) ?? ''
    rows.append(emptyRow(nextRowNumber(last)), { focusName: `steps.${index}.rows.${rows.fields.length}.value` })
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded-2xl bg-white p-3 ring-1 ring-stone-200">
      <div className="flex items-start gap-1">
        <IconButton label={isOpen ? `Replier l’étape ${n}` : `Déplier l’étape ${n}`} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
          {isOpen ? '▾' : '▸'}
        </IconButton>
        <TextField
          className="flex-1"
          label={`Titre de l’étape ${n}`}
          hideLabel
          placeholder={`Étape ${n} (ex : Tête)`}
          error={stepErrors?.title?.message}
          {...register(`steps.${index}.title`, { validate: requiredText, maxLength: maxChars(200) })}
        />
        <IconButton label={`Monter l’étape ${n}`} disabled={index === 0} onClick={onMoveUp}>
          ↑
        </IconButton>
        <IconButton label={`Descendre l’étape ${n}`} disabled={index === count - 1} onClick={onMoveDown}>
          ↓
        </IconButton>
        <IconButton label={`Supprimer l’étape ${n}`} disabled={count === 1} onClick={onRemove}>
          🗑
        </IconButton>
      </div>

      {!isOpen && (
        <p className="px-12 text-sm text-stone-500">
          {rows.fields.length} rang{rows.fields.length > 1 ? 's' : ''}
        </p>
      )}

      {isOpen && (
        <>
          <Button
            variant="ghost"
            className="self-start"
            aria-label={show3d ? `Masquer la 3D de l’étape ${n}` : `Voir l’étape ${n} en 3D`}
            onClick={onToggle3d}
          >
            {show3d ? 'Masquer la 3D' : 'Voir en 3D'}
          </Button>
          {show3d && <PieceSettingsFields step={n} piece={piece} onChange={changePiece} onCopies={onCopies} />}
          {show3d &&
            (step.analysis.shape.stitches.length ? (
              <StepPreview
                rows={values}
                analysis={step.analysis}
                baseColor={color}
                usedColors={colors}
                activeLine={activeRow === null ? null : activeRow + 1}
                onRecolor={recolorRows}
                onUndo={history.at(-1)?.after === written ? undo : undefined}
              />
            ) : (
              <p className="py-2 text-center text-stone-600">Écris un premier rang, par exemple « 6ms dans un cercle magique ».</p>
            ))}
          <p className="px-1 text-sm text-stone-500">Tape « / » dans un rang pour changer de couleur.</p>
          <ol className="flex flex-col gap-2">
            {rows.fields.map((row, r) => {
              const rowErrors = stepErrors?.rows?.[r]
              return (
                <li key={row.id} className="flex items-start gap-2">
                  <TextField
                    className="w-16 shrink-0"
                    label={`Numéro du rang ${r + 1} de l’étape ${n}`}
                    hideLabel
                    placeholder="N°"
                    error={rowErrors?.number?.message}
                    {...register(`steps.${index}.rows.${r}.number`, { validate: requiredText, maxLength: maxChars(20) })}
                  />
                  <RowInstructions
                    where={`rang ${r + 1} de l’étape ${n}`}
                    value={values[r]?.value ?? ''}
                    field={register(`steps.${index}.rows.${r}.value`, { validate: requiredText })}
                    error={rowErrors?.value?.message}
                    report={step.rows[r]}
                    usedColors={colors}
                    onFocus={() => setActiveRow(r)}
                    onChoosing={setChoosing}
                  />
                  <IconButton
                    label={`Supprimer le rang ${r + 1} de l’étape ${n}`}
                    disabled={rows.fields.length === 1}
                    onClick={() => rows.remove(r)}
                  >
                    🗑
                  </IconButton>
                </li>
              )
            })}
          </ol>
          <Button variant="ghost" className="self-start" aria-label={`Ajouter un rang à l’étape ${n}`} onClick={addRow}>
            + Rang
          </Button>
        </>
      )}
    </fieldset>
  )
}
