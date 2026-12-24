import { useMemo, useRef, useState } from 'react'
import { Quaternion, Vector3 } from 'three'
import type { Analysis } from '../core/analyze'
import { assemblyBounds, detach, placementFromWorld, resolveAssembly } from '../core/assembly'
import { carriedBy, effectivePlacement, FREE, twinOf, type Anchor, type Placement } from '../core/placement'
import { surfaceEnd } from '../core/surface'
import {
  addEyes,
  allCopies,
  eyeAnchor,
  makeMirror,
  removeCopy,
  removeEye,
  setEyeAnchor,
  setEyeDiameter,
  setPlacement,
  unlinkMirror,
} from '../project/operations'
import { pinFree, spreadForMirror } from '../project/placing'
import type { Piece, Project } from '../project/project'
import { AssemblyViewer, type DragMode } from '../viewer/AssemblyViewer'
import { View3dFrame } from '../../components/view3d/View3dFrame'
import { NumberField } from './NumberField'

const BUTTON =
  'min-h-11 rounded-xl bg-white px-3 text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-40 aria-pressed:bg-rose-600 aria-pressed:text-white aria-pressed:ring-rose-600'
const DANGER = `${BUTTON} text-red-700`
const FIELD = 'flex min-h-11 flex-wrap items-center gap-2'
const SELECT = 'min-h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-base ring-1 ring-stone-300'
const PANEL = 'flex flex-col gap-2 rounded-2xl bg-white p-3 ring-1 ring-stone-200'
const CHECKBOX = 'size-5 accent-rose-600'

const cm = (stitches: number, stitchWidthMm: number) =>
  ((stitches * stitchWidthMm) / 10).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

interface Props {
  project: Project
  analyze: (piece: Piece) => Analysis
  onChange: (change: (project: Project) => Project) => void
}

const degrees = (angle: number) => Math.round(((((angle * 180) / Math.PI) % 360) + 360) % 360)
const TURN_STEP = Math.PI / 12
const TURNS: [string, Vector3][] = [
  ['Basculer', new Vector3(1, 0, 0)],
  ['Pivoter', new Vector3(0, 1, 0)],
  ['Pencher', new Vector3(0, 0, 1)],
]
const AXES = ['Gauche-droite', 'Bas-haut', 'Arrière-avant']
const tenth = (n: number) => Math.round(n * 10) / 10

/** Round and angle of something attached, for exact or keyboard placement. */
function AnchorFields({ anchor, end, onChange }: {
  anchor: Omit<Anchor, 'parent'>
  end: number
  onChange: (patch: Partial<Anchor>) => void
}) {
  return (
    <>
      <label className={FIELD}>
        <input type="checkbox" className={CHECKBOX} checked={anchor.fromEnd} onChange={(e) => onChange(
          e.target.checked ? { fromEnd: true, round: 0, angle: -Math.PI / 2 } : { fromEnd: false, round: Math.max(0, end - 2) },
        )} />
        Au bout de la pièce
      </label>
      {!anchor.fromEnd && (
        <>
          <label className={FIELD}>
            Rang
            <NumberField value={tenth(anchor.round)} min={0} max={500} step={0.1} onChange={(round) => onChange({ round })} />
          </label>
          <label className={FIELD} title="90° = devant, 0° et 180° = côtés, 270° = derrière.">
            Tour
            <NumberField value={degrees(anchor.angle)} min={0} max={360} step={1} onChange={(d) => onChange({ angle: (d * Math.PI) / 180 })} />
            °
          </label>
        </>
      )}
    </>
  )
}

export function AssemblyScreen({ project, analyze, onChange }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<DragMode>('move')
  const [recenter, setRecenter] = useState(0)

  const copies = useMemo(() => {
    const pieces = new Map(project.pieces.map((p) => [p.id, { analysis: analyze(p), color: p.color }]))
    return allCopies(project).map((copy) => {
      const { analysis, color } = pieces.get(copy.pieceId)!
      return { ...copy, analysis, color, shape: analysis.shape }
    })
  }, [project, analyze])
  const assembly = useMemo(() => resolveAssembly({ copies, eyes: project.eyes }), [copies, project.eyes])
  const size = useMemo(() => assemblyBounds(assembly).getSize(new Vector3()), [assembly])
  const total = copies.reduce((sum, c) => sum + c.shape.stitches.length, 0)

  const labels = new Map<string, string>(copies.map((c) => [c.id, c.label]))
  project.eyes.forEach((eye, i) => labels.set(eye.id, `Œil n° ${i + 1}`))
  const copy = copies.find((c) => c.id === selectedId)
  const eye = project.eyes.find((e) => e.id === selectedId)
  const endOf = (id: string | null) => surfaceEnd(copies.find((c) => c.id === id)?.shape ?? { profile: [] })

  /** Pieces only shown in line so far keep their spot before anything else changes. */
  const edit = (change: (p: Project) => Project) => onChange((p) => change(pinFree(p, assembly)))
  const place = (id: string, placement: Placement) => edit((p) => setPlacement(p, id, placement))
  const beforeDrag = useRef<Project>(project)
  const turn = (id: string, placement: Placement, axis: Vector3, direction: number) => {
    const placed = assembly.copies.get(id)
    if (!placed) return
    const step = new Quaternion().setFromAxisAngle(axis, direction * TURN_STEP)
    const base = placement.parent ? placement : detach(assembly, id, placement)
    place(id, placementFromWorld(assembly, base, step.multiply(placed.quaternion)))
  }
  const blockedFor = (id: string) => carriedBy(copies, id)

  const copyPanel = () => {
    if (!copy) return null
    const placement = effectivePlacement(copies, copy.id)
    const twin = twinOf(copies, copy.id)
    const blocked = blockedFor(copy.id)
    const siblings = copies.filter((c) => c.pieceId === copy.pieceId).length
    const attach = (parent: string) =>
      place(copy.id, parent
        ? { ...FREE, parent, round: endOf(parent) / 2, angle: Math.PI / 2 }
        : detach(assembly, copy.id, placement))
    return (
      <div className={PANEL}>
        <h3 className="font-semibold">{copy.label}</h3>
        <label className={FIELD}>
          Posée sur
          <select className={SELECT} value={placement.parent ?? ''} onChange={(e) => attach(e.target.value)}>
            <option value="">rien (libre)</option>
            {copies.filter((c) => !blocked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        {placement.parent && (
          <>
            <AnchorFields
              key={copy.id}
              anchor={placement}
              end={endOf(placement.parent)}
              onChange={(patch) => place(copy.id, { ...placement, ...patch })}
            />
            <label className={FIELD} title="En largeurs de maille.">
              Enfoncer
              <input
                type="range"
                className="w-40 accent-rose-600"
                min={-1}
                max={6}
                step={0.1}
                value={placement.sink ?? assembly.copies.get(copy.id)?.sink ?? 0}
                onChange={(e) => place(copy.id, { ...placement, sink: Number(e.target.value) })}
              />
              <button type="button" className={BUTTON} disabled={placement.sink === null} onClick={() => place(copy.id, { ...placement, sink: null })}>Auto</button>
            </label>
          </>
        )}
        {!placement.parent && AXES.map((name, axis) => {
          const position = detach(assembly, copy.id, placement).position!
          return (
            <label className={FIELD} key={`${copy.id}-${name}`}>
              {name}
              <NumberField
                value={tenth((position[axis] * project.stitchWidthMm) / 10)}
                min={-1000}
                max={1000}
                step={0.1}
                onChange={(value) => {
                  const next = detach(assembly, copy.id, placement)
                  const moved = next.position!.map((n, i) => (i === axis ? (value * 10) / project.stitchWidthMm : n))
                  place(copy.id, { ...next, position: moved as Placement['position'] })
                }}
              />
              cm
            </label>
          )
        })}
        <div className="flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label="Orientation, par pas de 15°">
          {TURNS.map(([name, axis]) => (
            <span key={name} className="flex items-center gap-2">
              {name}
              <button type="button" className={BUTTON} aria-label={`${name} de −15°`} onClick={() => turn(copy.id, placement, axis, -1)}>−</button>
              <button type="button" className={BUTTON} aria-label={`${name} de +15°`} onClick={() => turn(copy.id, placement, axis, 1)}>+</button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} onClick={() => place(copy.id, { ...(placement.parent ? placement : detach(assembly, copy.id, placement)), rotation: FREE.rotation })}>
            Remettre droit
          </button>
          {twin ? (
            <button type="button" className={BUTTON} onClick={() => edit((p) => unlinkMirror(p, copy.id))}>Délier de {twin.label}</button>
          ) : (
            <button type="button" className={BUTTON}
              disabled={placement.parent !== null && placement.fromEnd}
              title={placement.fromEnd ? 'Au bout d’une pièce, le reflet tomberait au même endroit.' : undefined}
              onClick={() => edit((p) => makeMirror(spreadForMirror(p, copy.id, assembly), copy.id))}
            >
              Copier en miroir
            </button>
          )}
          <button type="button" className={BUTTON} onClick={() => edit((p) => addEyes(p, copy.id, surfaceEnd(copy.shape) * 0.55))}>Ajouter des yeux</button>
          {siblings > 1 && (
            <button type="button" className={DANGER} onClick={() => edit((p) => removeCopy(p, copy.id))}>Retirer cet exemplaire</button>
          )}
        </div>
      </div>
    )
  }

  const eyePanel = () => {
    const anchor = eye && eyeAnchor(project, eye.id)
    if (!eye || !anchor) return null
    return (
      <div className={PANEL}>
        <h3 className="font-semibold">{labels.get(eye.id)}</h3>
        <label className={FIELD}>
          Diamètre
          <NumberField key={eye.id} value={eye.diameterMm} min={2} max={60} step={0.5} onChange={(mm) => onChange((p) => setEyeDiameter(p, eye.id, mm))} />
          mm
        </label>
        <label className={FIELD}>
          Posé sur
          <select className={SELECT} value={anchor.parent} onChange={(e) => onChange((p) => setEyeAnchor(p, eye.id, { ...anchor, parent: e.target.value }))}>
            {copies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <AnchorFields
          key={`${eye.id}-anchor`}
          anchor={anchor}
          end={endOf(anchor.parent)}
          onChange={(patch) => onChange((p) => setEyeAnchor(p, eye.id, { ...anchor, ...patch }))}
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={DANGER} onClick={() => onChange((p) => removeEye(p, eye.id))}>Retirer cet œil</button>
        </div>
      </div>
    )
  }

  const item = (id: string) => (
    <li key={id}>
      <button type="button" className={BUTTON} aria-pressed={id === selectedId} onClick={() => setSelectedId(id)}>
        {labels.get(id)}
        {assembly.lost.includes(id) && <span className="font-semibold"> ⚠ rang disparu</span>}
      </button>
    </li>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <section className="relative h-[48dvh] shrink-0 md:h-auto md:flex-1" aria-label="Aperçu 3D">
        <View3dFrame className="h-full">
          <AssemblyViewer
            assembly={assembly}
            copies={copies}
            eyes={project.eyes}
            stitchWidthMm={project.stitchWidthMm}
            selectedId={selectedId}
            mode={mode}
            viewKey={String(recenter)}
            onSelect={setSelectedId}
            onPlace={place}
            onPlaceEye={(id, anchor) => onChange((p) => setEyeAnchor(p, id, anchor))}
            blockedFor={blockedFor}
            onDragStart={() => {
              beforeDrag.current = project
            }}
            onDragCancel={() => onChange(() => beforeDrag.current)}
          />
        </View3dFrame>
        <div className="absolute top-3 left-3 flex gap-2" role="group" aria-label="Effet du glissement">
          <button type="button" className={BUTTON} aria-pressed={mode === 'move'} onClick={() => setMode('move')}>Déplacer</button>
          <button type="button" className={BUTTON} aria-pressed={mode === 'turn'} onClick={() => setMode('turn')}>Tourner</button>
        </div>
        {total === 0 ? (
          <p className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center">Écris d’abord le pattern d’une pièce.</p>
        ) : (
          <p className="pointer-events-none absolute bottom-3 left-3 text-sm font-semibold">
            ≈ {cm(size.x, project.stitchWidthMm)} cm de large, {cm(size.y, project.stitchWidthMm)} cm de haut
            <span className="block font-normal">{total.toLocaleString('fr-FR')} mailles</span>
          </p>
        )}
        <button type="button" className={`${BUTTON} absolute right-3 bottom-3`} onClick={() => setRecenter((n) => n + 1)}>Recentrer</button>
      </section>
      <section className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:max-w-sm" aria-label="Pièces et réglages">
        <p className={`text-sm text-stone-600 ${selectedId ? 'max-md:hidden' : ''}`}>
          Glisse une pièce sur une autre pour la poser. Glisse-la dans le vide pour la détacher.
          Le mode « Tourner » change son orientation.
        </p>
        <label className={FIELD}>
          Une maille fait
          <NumberField value={project.stitchWidthMm} min={0.5} max={50} step={0.5} onChange={(stitchWidthMm) => onChange((p) => ({ ...p, stitchWidthMm }))} />
          mm
        </label>
        <ul className="-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 py-1 *:shrink-0 md:flex-wrap" aria-label="Pièces de l’ouvrage">
          {copies.filter((c) => c.shape.stitches.length).map((c) => item(c.id))}
          {project.eyes.map((e) => item(e.id))}
        </ul>
        {assembly.lost.length > 0 && (
          <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            Rang disparu pour : {assembly.lost.map((id) => labels.get(id)).join(', ')}. Posé au rang le plus proche.
          </p>
        )}
        {copyPanel() ?? eyePanel() ?? <p className="text-stone-600">Choisis une pièce dans la liste ou dans la 3D pour la régler.</p>}
      </section>
    </div>
  )
}
