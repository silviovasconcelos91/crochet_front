import { describe, expect, test } from 'vitest'
import { analyze } from '../core/analyze'
import { centerOf, detach, resolveAssembly } from '../core/assembly'
import { addEyes, allCopies, eyeAnchor, makeMirror, removeCopy, removePiece, setCopies, setEyeAnchor, setPlacement, unlinkMirror } from './operations'
import { effectivePlacement, FREE, type Placement } from '../core/placement'
import { addPiece, createProject } from './project.fixture'
import { pinFree, spreadForMirror } from './placing'
import { createBear } from './bear.fixture'
import { type Project } from './project'

const TUBE = '6 ms\n6 aug\nR3-12 : 12 ms'
const resolve = (p: Project) => {
  const copies = allCopies(p).map((c) => {
    const piece = p.pieces.find((x) => x.id === c.pieceId)!
    return { ...c, shape: analyze(piece.source, piece).shape }
  })
  return resolveAssembly({ copies, eyes: p.eyes })
}
const parentOf = (p: Project, id: string) => effectivePlacement(allCopies(p), id).parent
const center = (p: Project, id: string) => centerOf(resolve(p).copies.get(id)!).toArray().map((n) => Math.round(n * 100) / 100 + 0)
const on = (parent: string, angle = 0.3): Placement => ({ ...FREE, parent, round: 6, angle })

/** `n` tube pieces, one copy each; returns the copy ids. */
function tubes(n: number) {
  let p = createProject('x', TUBE)
  for (let i = 1; i < n; i++) p = addPiece(p)
  p = { ...p, pieces: p.pieces.map((x) => ({ ...x, source: TUBE })) }
  return { p, ids: p.pieces.map((x) => x.copies[0].id) }
}
/** Body, two linked arms on it, two linked hands on the arms, two eyes across the arms. */
function linked() {
  const { p, ids: [body, arm, hand] } = tubes(3)
  let q = makeMirror(setPlacement(p, arm, on(body)), arm)
  const arm2 = q.pieces[1].copies[1].id
  q = makeMirror(setPlacement(q, hand, on(arm)), hand)
  const hand2 = q.pieces[2].copies[1].id
  return { p: q, body, arm, arm2, hand, hand2 }
}

describe('pièces jamais placées', () => {
  test('déplacer une pièce n’en bouge aucune autre', () => {
    const { p, ids: [a, b, c] } = tubes(3)
    const before = center(p, a)
    const beforeC = center(p, c)
    const pinned = pinFree(p, resolve(p))
    const moved = setPlacement(pinned, b, { ...FREE, position: [-30, 5, 0] })
    expect(center(moved, a)).toEqual(before)
    expect(center(moved, c)).toEqual(beforeC)
  })
  test('l’ourson reste en place quand on détache un bras', () => {
    const bear = createBear()
    const [body, arm] = [bear.pieces[0].copies[0].id, bear.pieces[4].copies[0].id]
    const pinned = pinFree(bear, resolve(bear))
    const moved = setPlacement(pinned, arm, { ...FREE, position: [-40, 0, 0] })
    expect(center(moved, body)).toEqual(center(bear, body))
  })
})

describe('paires sur des paires', () => {
  test('chaque main est sur son bras', () => {
    const { p, arm, arm2, hand, hand2 } = linked()
    expect([parentOf(p, hand), parentOf(p, hand2)]).toEqual([arm, arm2])
  })
  test('délier les bras ne bouge pas les mains', () => {
    const { p, arm, hand2 } = linked()
    const after = unlinkMirror(p, arm)
    expect(center(after, hand2)).toEqual(center(p, hand2))
  })
  test('retirer un bras ne libère que sa main', () => {
    for (const removeSource of [true, false]) {
      const { p, arm, arm2, hand, hand2 } = linked()
      const [gone, stays] = removeSource ? [arm, arm2] : [arm2, arm]
      const [loose, kept] = removeSource ? [hand, hand2] : [hand2, hand]
      const after = removeCopy(p, gone)
      expect(parentOf(after, kept)).toBe(stays)
      expect(center(after, kept)).toEqual(center(p, kept))
      expect(parentOf(after, loose)).toBeNull()
    }
  })
  test('copier la tête en miroir ne déplace ni oreilles ni yeux', () => {
    const { p, ids: [body, head, ear] } = tubes(3)
    let q = makeMirror(setPlacement(setPlacement(p, head, on(body, 0)), ear, on(head)), ear)
    q = addEyes(q, head, 6)
    const ear2 = q.pieces[2].copies[1].id
    const after = makeMirror(q, head)
    expect(parentOf(after, ear2)).toBe(head)
    expect(after.eyes.map((e) => eyeAnchor(after, e.id)!.parent)).toEqual([head, head])
  })
  test('« Ajouter des yeux » en met deux sur la pièce choisie', () => {
    const { p, arm2 } = linked()
    const q = addEyes(p, arm2, 4)
    expect(q.eyes.map((e) => eyeAnchor(q, e.id)!.parent)).toEqual([arm2, arm2])
  })
  test('déplacer une main sur le corps y amène les deux', () => {
    const { p, body, hand, hand2 } = linked()
    const q = setPlacement(p, hand2, on(body, 2))
    expect([parentOf(q, hand), parentOf(q, hand2)]).toEqual([body, body])
    expect(effectivePlacement(allCopies(q), hand2).angle).toBeCloseTo(2)
  })
})

describe('yeux déplacés vers une autre pièce', () => {
  const setup = () => {
    const { p, ids: [body, head] } = tubes(2)
    const q = addEyes(p, body, 6)
    return { q: setEyeAnchor(q, q.eyes[0].id, { parent: head, round: 5, fromEnd: false, angle: 1 }), body, head }
  }
  test('supprimer l’ancienne pièce les garde tous les deux', () => {
    const { q } = setup()
    expect(removePiece(q, q.pieces[0].id).eyes).toHaveLength(2)
  })
  test('supprimer la nouvelle les retire tous les deux', () => {
    const { q } = setup()
    expect(removePiece(q, q.pieces[1].id).eyes).toEqual([])
  })
})

describe('copier en miroir', () => {
  test('n’utilise jamais un exemplaire qui porte quelque chose', () => {
    const p = setCopies(createProject('x', TUBE), '', 1)
    const two = setCopies(p, p.pieces[0].id, 2)
    const [a, b] = two.pieces[0].copies.map((c) => c.id)
    const q = makeMirror(setPlacement(two, b, on(a)), b)
    expect(q.pieces[0].copies).toHaveLength(3)
    expect(parentOf(q, b)).toBe(a)
    expect(parentOf(q, a)).toBeNull()
  })
  test('au milieu de la pièce porteuse : la paire est écartée', () => {
    const { p, ids: [body, arm] } = tubes(2)
    const front = setPlacement(p, arm, on(body, Math.PI / 2))
    const q = makeMirror(spreadForMirror(front, arm, resolve(front)), arm)
    const [x1, x2] = q.pieces[1].copies.map((c) => center(q, c.id)[0])
    expect(Math.abs(x1 - x2)).toBeGreaterThan(2)
  })
  test('pièce libre : le reflet se pose à côté', () => {
    const { p, ids: [a] } = tubes(1)
    const pinned = pinFree(p, resolve(p))
    const q = makeMirror(spreadForMirror(pinned, a, resolve(pinned)), a)
    const [x1, x2] = q.pieces[0].copies.map((c) => center(q, c.id)[0])
    expect(x1).toBe(0)
    expect(Math.abs(x1 - x2)).toBeGreaterThan(resolve(q).copies.get(a)!.shape.width)
  })
})

test('détacher un bras lié laisse son reflet en place, même loin du centre', () => {
  const { p, body, arm, arm2 } = linked()
  const far = setPlacement(p, body, { ...FREE, position: [20, 6, 0] })
  for (const [moved, other] of [[arm, arm2], [arm2, arm]]) {
    const after = setPlacement(far, moved, detach(resolve(far), moved, effectivePlacement(allCopies(far), moved)))
    expect(center(after, moved)[0]).toBeCloseTo(center(far, moved)[0], 1)
    expect(center(after, other)[0]).toBeCloseTo(center(far, other)[0], 1)
  }
})

test('l’enfoncement automatique est connu', () => {
  const { p, ids: [body, arm] } = tubes(2)
  const q = setPlacement(p, arm, on(body))
  const sink = resolve(q).copies.get(arm)!.sink
  const fixed = setPlacement(q, arm, { ...on(body), sink })
  expect(center(fixed, arm)).toEqual(center(q, arm))
})
