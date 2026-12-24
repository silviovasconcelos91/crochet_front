import { Euler, Quaternion } from 'three'
import { FREE, type Placement, type Quat } from '../core/placement'
import { createPiece, createProject } from './project.fixture'
import { createCopy, newId, type Eye, type Piece, type Project } from './project'

const FUR = '#b9783f'
const LIGHT = '#f3e6c4'
const FRONT = Math.PI / 2

const HEAD = `R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3 : (1 ms, 1 aug) x6 (18)
R4 : (2 ms, 1 aug) x6 (24)
R5 : (3 ms, 1 aug) x6 (30)
R6 : (4 ms, 1 aug) x6 (36)
R7-12 : 36 ms (36)
R13 : (4 ms, 1 dim) x6 (30)
R14 : (3 ms, 1 dim) x6 (24)
R15 : (2 ms, 1 dim) x6 (18)
# Rembourrer, puis coudre sur le corps
`
const BODY = `R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3 : (1 ms, 1 aug) x6 (18)
R4 : (2 ms, 1 aug) x6 (24)
R5 : (3 ms, 1 aug) x6 (30)
R6-10 : 30 ms (30)
R11 : (3 ms, 1 dim) x6 (24)
R12-13 : 24 ms (24)
R14 : (2 ms, 1 dim) x6 (18)
R15 : 18 ms (18)
`
const EAR = `R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3-5 : 12 ms (12)
# Ne pas rembourrer, aplatir
`
const MUZZLE = `R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3 : (1 ms, 1 aug) x6 (18)
R4 : 18 ms (18)
`
const ARM = `couleur : crème
R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
couleur : caramel
R3-4 : 12 ms (12)
R5 : (2 ms, 1 dim) x3 (9)
R6-11 : 9 ms (9)
# Peu rembourrer, pincer le haut
`
const LEG = `couleur : crème
R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3 : (1 ms, 1 aug) x6 (18)
couleur : caramel
R4-5 : 18 ms (18)
R6 : (1 ms, 1 dim) x6 (12)
R7-9 : 12 ms (12)
`

const turned = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z)).toArray() as Quat

/** An assembled bear, to start from. */
export function createBear(): Project {
  const body = createPiece('Corps', BODY, { color: FUR })
  const bodyId = body.copies[0].id
  const head = createPiece('Tête', HEAD, {
    color: FUR,
    copies: [createCopy({ ...FREE, parent: bodyId, fromEnd: true, angle: -FRONT })],
  })
  const headId = head.copies[0].id

  const single = (name: string, source: string, placement: Partial<Placement>, settings: Partial<Piece> = {}) =>
    createPiece(name, source, { color: FUR, ...settings, copies: [createCopy({ ...FREE, ...placement })] })
  const pair = (...args: Parameters<typeof single>) => {
    const piece = single(...args)
    const [first] = piece.copies
    return { ...piece, copies: [first, { ...createCopy({ ...FREE, parent: first.placement.parent }), mirrorOf: first.id }] }
  }
  const eye = (mirrorOf: string | null): Eye => ({
    id: newId(),
    parent: headId,
    round: 8.1,
    fromEnd: false,
    angle: FRONT - 0.4,
    diameterMm: 8,
    mirrorOf,
  })
  const firstEye = eye(null)

  return {
    ...createProject('Ourson'),
    pieces: [
      body,
      head,
      single('Museau', MUZZLE, { parent: headId, round: 11.4, angle: FRONT, sink: 1.6 }, { color: LIGHT }),
      pair('Oreille', EAR, { parent: headId, round: 4.6, angle: 0, sink: 0.8, rotation: turned(0, FRONT, 0) }, { stuffed: false, flattened: true }),
      pair('Bras', ARM, { parent: bodyId, round: 13, angle: 0.15, rotation: turned(0.75, 0, 0) }, { pinched: true }),
      pair('Jambe', LEG, { parent: bodyId, round: 5, angle: 0.85 }),
    ],
    eyes: [firstEye, eye(firstEye.id)],
  }
}
