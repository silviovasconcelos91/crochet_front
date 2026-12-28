import { useState } from 'react'
import { LazyPieceViewer } from '../../components/view3d/LazyPieceViewer'
import { View3dFrame } from '../../components/view3d/View3dFrame'
import type { Analysis } from '../../crochet3d/core/analyze'
import { paletteOptions } from '../../crochet3d/paletteOptions'
import { recolor, type RangeChoice } from '../../crochet3d/recolor'
import type { Tool } from '../../crochet3d/selection'
import type { RowValues } from './formModel'

interface StepPreviewProps {
  rows: RowValues[]
  analysis: Analysis
  baseColor: string
  /** Couleurs de la pièce, celle de départ en premier. */
  usedColors: { name: string; hex: string }[]
  activeLine: number | null
  onRecolor: (rows: RowValues[]) => void
  /** Absent quand il n'y a rien à annuler. */
  onUndo?: () => void
}

const TOOLS: { tool: Tool; label: string; help: string }[] = [
  { tool: 'stitch', label: 'Maille', help: 'Touche une maille pour l’ajouter ou l’enlever.' },
  { tool: 'zone', label: 'Zone', help: 'Glisse d’un coin à l’autre de la zone.' },
  { tool: 'round', label: 'Rang', help: 'Touche un rang, ou glisse sur plusieurs.' },
]
const NONE: ReadonlySet<number> = new Set()
const TOGGLE =
  'min-h-11 rounded-xl bg-white px-3 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-40 aria-pressed:bg-rose-600 aria-pressed:text-white aria-pressed:ring-rose-600'

/** Amène la question à l'écran en laissant la 3D visible autant que possible. */
const bringIn = (el: HTMLElement | null) => {
  el?.querySelector('button')?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'nearest' })
}

/** « 3, 4 et 7 » */
const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : items[0])
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

/** La 3D d'une étape. On peut y choisir des mailles et leur donner une couleur, écrite dans les rangs. */
export function StepPreview({ rows, analysis, baseColor, usedColors, activeLine, onRecolor, onUndo }: StepPreviewProps) {
  const [tool, setTool] = useState<Tool | null>(null)
  const [selection, setSelection] = useState({ of: analysis, stitches: NONE })
  const [showAll, setShowAll] = useState(false)
  const [free, setFree] = useState(baseColor)
  const [message, setMessage] = useState('')
  const [question, setQuestion] = useState<{ of: Analysis; hex: string; lines: string[]; canSplit: boolean } | null>(null)

  // Une sélection ne vaut que pour les mailles sur lesquelles elle a été faite.
  const selected = selection.of === analysis ? selection.stitches : NONE
  const select = (stitches: ReadonlySet<number>) => {
    setSelection({ of: analysis, stitches })
    setMessage('')
    setQuestion(null)
  }

  const paint = (hex: string, choice?: RangeChoice) => {
    const result = recolor(rows, selected, hex, baseColor, choice)
    setQuestion(null)
    if (result.kind === 'ranges') {
      setQuestion({ of: analysis, hex, lines: result.rows.map((i) => rows[i].number), canSplit: result.canSplit })
      return
    }
    if (result.kind === 'refused') {
      const where = result.row === null ? 'Ces rangs n’ont' : `La ligne ${rows[result.row].number} n’a`
      setMessage(`${where} pas pu être réécrit${result.row === null ? 's' : 'e'} sans risque : rien n’a changé. Tape « / » dans le texte pour y mettre la couleur.`)
      return
    }
    setShowAll(false)
    setSelection({ of: analysis, stitches: NONE })
    const numbers = result.changed.map((i) => result.rows[i].number)
    if (!numbers.length) {
      setMessage('Ces mailles ont déjà cette couleur.')
      return
    }
    setMessage(`${plural(numbers.length, 'Ligne modifiée', 'Lignes modifiées')} : ${list(numbers)}.`)
    onRecolor(result.rows)
  }

  const swatches = showAll
    ? paletteOptions('', usedColors).flatMap((o) => (o.hex ? [{ name: o.label, hex: o.hex }] : []))
    : usedColors
  const nothing = selected.size === 0
  const asked = question?.of === analysis ? question : null

  return (
    // Sur téléphone, le clavier ne laisserait plus de place : la vue défile avec la page.
    // Avec les outils ouverts non plus : ils cacheraient les rangs.
    <div className={`top-14 z-20 -mx-3 flex flex-col gap-2 bg-white px-3 py-2 ${tool ? '' : 'pointer-fine:sticky'}`}>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={TOGGLE}
          aria-pressed={tool === null}
          onClick={() => {
            setTool(null)
            setQuestion(null)
          }}
        >
          Tourner
        </button>
        <button type="button" className={TOGGLE} aria-pressed={tool !== null} onClick={() => setTool(tool ?? 'stitch')}>
          Sélectionner
        </button>
        {onUndo && (
          <button
            type="button"
            className={`${TOGGLE} ml-auto`}
            aria-label="Annuler la coloration"
            onClick={() => {
              onUndo()
              setMessage('Coloration annulée.')
            }}
          >
            ↶ Annuler
          </button>
        )}
      </div>
      <View3dFrame className={`rounded-2xl select-none ${tool ? 'h-[42dvh]' : 'h-[30dvh]'}`}>
        <LazyPieceViewer
          analysis={analysis}
          baseColor={baseColor}
          activeLine={activeLine}
          viewKey=""
          scrollable
          select={tool ? { tool, selected, onChange: select } : undefined}
        />
      </View3dFrame>
      {tool && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
            {TOOLS.map((t) => (
              <button key={t.tool} type="button" className={TOGGLE} aria-pressed={tool === t.tool} onClick={() => setTool(t.tool)}>
                {t.label}
              </button>
            ))}
            {nothing ? (
              <span className="basis-full">
                {TOOLS.find((t) => t.tool === tool)!.help} Deux doigts, ou le clic droit, tournent la pièce.
              </span>
            ) : (
              <>
                <span>
                  {selected.size} {plural(selected.size, 'maille choisie', 'mailles choisies')}
                </span>
                <button type="button" className={TOGGLE} onClick={() => select(NONE)}>
                  Vider
                </button>
              </>
            )}
          </div>
          <div role="group" aria-label="Couleur des mailles choisies" className="flex max-h-40 flex-wrap items-center gap-1.5 overflow-y-auto p-0.5">
            {swatches.map((c) => (
              <button
                key={c.hex}
                type="button"
                aria-label={c.name}
                title={c.name}
                disabled={nothing}
                onClick={() => paint(c.hex)}
                className="size-11 rounded-xl ring-1 ring-black/25 ring-inset disabled:opacity-40"
                style={{ background: c.hex }}
              />
            ))}
            {!showAll && (
              <button type="button" className={TOGGLE} disabled={nothing} onClick={() => setShowAll(true)}>
                Autre…
              </button>
            )}
            {showAll && (
              <span className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="Couleur libre"
                  value={free}
                  onChange={(e) => setFree(e.target.value)}
                  className="h-11 w-12 rounded-xl border border-stone-300 bg-white p-1"
                />
                <button type="button" className={TOGGLE} disabled={nothing} onClick={() => paint(free)}>
                  Utiliser
                </button>
              </span>
            )}
          </div>
        </>
      )}
      {asked && (
        <div
          ref={bringIn}
          role="alertdialog"
          aria-label={
            asked.lines.length > 1 ? `Les lignes ${list(asked.lines)} décrivent plusieurs rangs` : `La ligne ${asked.lines[0]} décrit plusieurs rangs`
          }
          className="flex scroll-mt-20 scroll-mb-28 flex-col gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200"
        >
          <p>
            Tu n’as choisi qu’une partie de {asked.lines.length > 1 ? 'leurs' : 'ses'} rangs ({list(asked.lines)}).
            {asked.canSplit &&
              ' Séparer ajoute des lignes : si ce pattern est commencé, l’avancement peut se décaler, le tien et celui des autres s’il est public.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={TOGGLE} onClick={() => paint(asked.hex, 'all')}>
              Colorer tous {asked.lines.length > 1 ? 'leurs' : 'ses'} rangs
            </button>
            {asked.canSplit && (
              <button type="button" className={TOGGLE} onClick={() => paint(asked.hex, 'split')}>
                Séparer {plural(asked.lines.length, 'la ligne', 'les lignes')}
              </button>
            )}
            <button type="button" className={TOGGLE} onClick={() => setQuestion(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      <p role="status" className="text-sm text-stone-700 empty:hidden">
        {message}
      </p>
    </div>
  )
}
