import { describe, expect, test } from 'vitest'
import { addEyes, allCopies, makeMirror, removeCopy, removeEye, removePiece, setCopies, setEyeAnchor, setEyeDiameter, setPlacement, unlinkMirror } from './operations'
import { FREE, type Placement } from '../core/placement'
import { addPiece, createProject } from './project.fixture'
import { type Project } from './project'

const on = (parent: string, angle = 0): Placement => ({ ...FREE, parent, round: 3, angle })

/** Body with an arm on it. */
function setup() {
  const project = addPiece(createProject('Ourson'))
  const [body, arm] = project.pieces
  return { project: setPlacement(project, arm.copies[0].id, on(body.copies[0].id)), body, arm, bodyId: body.copies[0].id, armId: arm.copies[0].id }
}
const copy = (p: Project, id: string) => allCopies(p).find((c) => c.id === id)!

describe('pièces', () => {
  test('ajouter : nom libre, un exemplaire', () => {
    const p = addPiece(addPiece(createProject('x')))
    expect(p.pieces.map((x) => x.name)).toEqual(['Pièce 1', 'Pièce 2', 'Pièce 3'])
    expect(p.pieces.every((x) => x.copies.length === 1)).toBe(true)
    expect(new Set(p.pieces.map((x) => x.id)).size).toBe(3)
  })
  test('retirer : ce qu’elle portait est libéré, ses yeux partent', () => {
    const { project, body, bodyId, armId } = setup()
    const p = removePiece(addEyes(project, bodyId, 5), body.id)
    expect(p.pieces).toHaveLength(1)
    expect(copy(p, armId).placement.parent).toBeNull()
    expect(p.eyes).toEqual([])
  })
  test('la dernière pièce ne se retire pas', () => {
    const p = createProject('x')
    expect(removePiece(p, p.pieces[0].id)).toBe(p)
  })
})

describe('exemplaires', () => {
  test('changer le nombre garde les premiers', () => {
    const { project, arm, armId } = setup()
    const three = setCopies(project, arm.id, 3)
    expect(three.pieces[1].copies).toHaveLength(3)
    const one = setCopies(three, arm.id, 1)
    expect(one.pieces[1].copies.map((c) => c.id)).toEqual([armId])
  })
  test('noms : numérotés seulement s’il y en a plusieurs', () => {
    const { project, arm } = setup()
    expect(allCopies(setCopies(project, arm.id, 2)).map((c) => c.label)).toEqual(['Pièce 1', 'Pièce 2 n° 1', 'Pièce 2 n° 2'])
  })
  test('retirer la source d’un miroir : le reflet garde sa place', () => {
    const { project, armId } = setup()
    const p = makeMirror(project, armId)
    const other = allCopies(p).find((c) => c.mirrorOf === armId)!
    const after = removeCopy(p, armId)
    expect(copy(after, other.id).mirrorOf).toBeNull()
    expect(copy(after, other.id).placement.angle).toBeCloseTo(Math.PI)
  })
  test('le dernier exemplaire ne se retire pas', () => {
    const { project, armId } = setup()
    expect(removeCopy(project, armId)).toBe(project)
  })
})

describe('miroir', () => {
  test('utilise l’exemplaire pas encore placé avant d’en ajouter un', () => {
    const { project, arm, armId } = setup()
    expect(makeMirror(setCopies(project, arm.id, 2), armId).pieces[1].copies).toHaveLength(2)
    expect(makeMirror(project, armId).pieces[1].copies).toHaveLength(2)
  })
  test('déjà en miroir : rien ne change', () => {
    const { project, armId } = setup()
    const p = makeMirror(project, armId)
    expect(makeMirror(p, armId)).toBe(p)
  })
  test('déplacer le reflet déplace la source', () => {
    const { project, bodyId, armId } = setup()
    const p = makeMirror(project, armId)
    const other = allCopies(p).find((c) => c.mirrorOf)!
    const moved = setPlacement(p, other.id, on(bodyId, 0.5))
    expect(copy(moved, armId).placement.angle).toBeCloseTo(Math.PI - 0.5)
    expect(copy(moved, armId).placement.parent).toBe(bodyId)
  })
  test('délier, depuis l’un ou l’autre', () => {
    const { project, armId } = setup()
    const p = makeMirror(project, armId)
    const other = allCopies(p).find((c) => c.mirrorOf)!
    for (const id of [armId, other.id]) {
      const free = unlinkMirror(p, id)
      expect(allCopies(free).every((c) => c.mirrorOf === null)).toBe(true)
      expect(copy(free, other.id).placement.angle).toBeCloseTo(Math.PI)
    }
  })
})

describe('yeux', () => {
  test('ajoutés par paire en miroir, devant', () => {
    const { project, bodyId } = setup()
    const { eyes } = addEyes(project, bodyId, 5)
    expect(eyes).toHaveLength(2)
    expect(eyes[1].mirrorOf).toBe(eyes[0].id)
    expect(Math.sin(eyes[0].angle)).toBeGreaterThan(0.8)
  })
  test('le diamètre change pour les deux, la place suit le miroir', () => {
    const { project, bodyId } = setup()
    let p = addEyes(project, bodyId, 5)
    p = setEyeDiameter(p, p.eyes[1].id, 12)
    expect(p.eyes.map((e) => e.diameterMm)).toEqual([12, 12])
    p = setEyeAnchor(p, p.eyes[1].id, { parent: bodyId, round: 4, fromEnd: false, angle: 1 })
    expect(p.eyes[0]).toMatchObject({ round: 4 })
    expect(p.eyes[0].angle).toBeCloseTo(Math.PI - 1)
  })
  test('retirer un œil garde l’autre à sa place', () => {
    const { project, bodyId } = setup()
    const p = addEyes(project, bodyId, 5)
    const after = removeEye(p, p.eyes[0].id)
    expect(after.eyes).toHaveLength(1)
    expect(after.eyes[0].mirrorOf).toBeNull()
    expect(Math.cos(after.eyes[0].angle)).toBeCloseTo(-Math.cos(p.eyes[0].angle))
  })
})
