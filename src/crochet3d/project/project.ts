import { FREE, type AssemblyEye, type Placement, type Quat } from '../core/placement'
import { DEFAULT_COLOR } from '../steps'

export const DEFAULT_STITCH_WIDTH_MM = 5
export const DEFAULT_EYE_MM = 8
export const MAX_COPIES = 12
const VERSION = 1

export interface Copy {
  id: string
  placement: Placement
  /** Reflet gauche-droite d'un autre exemplaire de la même pièce. */
  mirrorOf: string | null
}

export interface Eye extends AssemblyEye {
  diameterMm: number
}

/** Ce que la 3D sait d'une étape, en plus de son titre et de ses rangs. */
export interface PieceSettings {
  id: string
  color: string
  stuffed: boolean
  flattened: boolean
  pinched: boolean
  /** Au moins un. */
  copies: Copy[]
}

export interface Piece extends PieceSettings {
  name: string
  source: string
}

export interface Project {
  stitchWidthMm: number
  pieces: Piece[]
  eyes: Eye[]
}

/** Contenu du champ `model3d` de l'API : une entrée de `pieces` par étape, dans l'ordre. */
export interface Model3d {
  stitchWidthMm: number
  pieces: PieceSettings[]
  eyes: Eye[]
}

/** `crypto.randomUUID` manque sur les pages en http simple. */
export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')

export const createCopy = (placement: Placement = FREE): Copy => ({ id: newId(), placement, mirrorOf: null })

export const createSettings = (): PieceSettings => ({
  id: newId(),
  color: DEFAULT_COLOR,
  stuffed: true,
  flattened: false,
  pinched: false,
  copies: [createCopy()],
})

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isId = (v: unknown): v is string => typeof v === 'string' && v !== ''
const between = (v: unknown, min: number, max: number): v is number => isNumber(v) && v >= min && v <= max
const numbers = (v: unknown, length: number) => (Array.isArray(v) && v.length === length && v.every(isNumber) ? v : null)

/** Tout ce qui est inutilisable redevient « jamais placé ». */
function readPlacement(v: unknown): Placement {
  if (!isRecord(v)) return FREE
  const rotation = numbers(v.rotation, 4)
  return {
    parent: isId(v.parent) ? v.parent : null,
    round: isNumber(v.round) ? Math.max(0, v.round) : FREE.round,
    fromEnd: v.fromEnd === true,
    angle: isNumber(v.angle) ? v.angle : FREE.angle,
    sink: isNumber(v.sink) ? v.sink : null,
    position: numbers(v.position, 3) as Placement['position'],
    mirrorX: isNumber(v.mirrorX) ? v.mirrorX : 0,
    rotation: rotation && Math.hypot(...rotation) > 0.01 ? (rotation as Quat) : FREE.rotation,
  }
}

/** Deux éléments de même identifiant bougeraient ensemble. */
function unique<T extends { id: string }>(item: T, seen: Set<string>): T {
  const result = seen.has(item.id) ? { ...item, id: newId() } : item
  seen.add(result.id)
  return result
}

function readSettings(v: unknown, copyIds: Set<string>): PieceSettings {
  if (!isRecord(v)) return createSettings()
  const copies = (Array.isArray(v.copies) ? v.copies.slice(0, MAX_COPIES) : []).filter(isRecord).map((c) =>
    unique({ id: isId(c.id) ? c.id : newId(), placement: readPlacement(c.placement), mirrorOf: isId(c.mirrorOf) ? c.mirrorOf : null }, copyIds),
  )
  return {
    id: isId(v.id) ? v.id : newId(),
    color: typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : DEFAULT_COLOR,
    stuffed: v.stuffed !== false,
    flattened: v.flattened === true,
    pinched: v.pinched === true,
    copies: copies.length ? copies : [createCopy()],
  }
}

function readEyes(v: unknown, pieces: PieceSettings[]): Eye[] {
  const parents = new Set(pieces.flatMap((p) => p.copies.map((c) => c.id)))
  const seen = new Set<string>()
  return (Array.isArray(v) ? v : []).filter(isRecord).flatMap((e) => {
    if (!isId(e.id) || !isId(e.parent) || !parents.has(e.parent) || !isNumber(e.round) || !isNumber(e.angle)) return []
    const eye: Eye = {
      id: e.id,
      parent: e.parent,
      round: Math.max(0, e.round),
      fromEnd: e.fromEnd === true,
      angle: e.angle,
      diameterMm: between(e.diameterMm, 2, 60) ? e.diameterMm : DEFAULT_EYE_MM,
      mirrorOf: isId(e.mirrorOf) ? e.mirrorOf : null,
    }
    return unique(eye, seen)
  })
}

function parseModel(json: string | null | undefined): Record<string, unknown> | null {
  if (!json) return null
  try {
    const data: unknown = JSON.parse(json)
    return isRecord(data) && data.version === VERSION && Array.isArray(data.pieces) ? data : null
  } catch {
    return null
  }
}

/** Un contenu présent mais illisible, ou d'une version plus récente : à ne pas écraser sans raison. */
export const isUnknownModel = (json: string | null | undefined): boolean => Boolean(json) && parseModel(json) === null

/** Toujours une pièce par étape : ce qui manque ou ne se lit pas prend les réglages par défaut. */
export function readModel(json: string | null | undefined, stepCount: number): Model3d {
  const data = parseModel(json)
  const raw = (data?.pieces ?? []) as unknown[]
  const [copyIds, pieceIds] = [new Set<string>(), new Set<string>()]
  const pieces = Array.from({ length: stepCount }, (_, i) => unique(readSettings(raw[i], copyIds), pieceIds))
  return {
    stitchWidthMm: between(data?.stitchWidthMm, 0.5, 50) ? data.stitchWidthMm : DEFAULT_STITCH_WIDTH_MM,
    pieces,
    eyes: readEyes(data?.eyes, pieces),
  }
}

const isDefault = ({ stitchWidthMm, pieces, eyes }: Model3d) =>
  stitchWidthMm === DEFAULT_STITCH_WIDTH_MM &&
  !eyes.length &&
  pieces.every(
    (p) =>
      p.color === DEFAULT_COLOR && p.stuffed && !p.flattened && !p.pinched && p.copies.length === 1 &&
      !p.copies[0].placement.parent && !p.copies[0].placement.position,
  )

/** Le champ `model3d` à envoyer ; null tant que rien n'a été réglé. */
export function writeModel(model: Model3d): string | null {
  if (isDefault(model)) return null
  return JSON.stringify({ version: VERSION, stitchWidthMm: model.stitchWidthMm, pieces: model.pieces, eyes: model.eyes }, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v))
}
