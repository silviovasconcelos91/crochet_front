import { expect, test } from 'vitest'
import { analyze } from '../core/analyze'
import { assemblyBounds, resolveAssembly } from '../core/assembly'
import { allCopies } from './operations'
import { createBear } from './bear.fixture'

test('chaque pièce de l’ourson est sans erreur ni avertissement', () => {
  for (const piece of createBear().pieces) {
    expect([piece.name, analyze(piece.source, piece).diagnostics]).toEqual([piece.name, []])
  }
})

test('tout est assemblé en un seul ouvrage symétrique', () => {
  const bear = createBear()
  const shapes = new Map(bear.pieces.map((p) => [p.id, analyze(p.source, p).shape]))
  const copies = allCopies(bear).map((c) => ({ ...c, shape: shapes.get(c.pieceId)! }))
  const assembly = resolveAssembly({ copies, eyes: bear.eyes })
  expect(assembly.lost).toEqual([])
  expect([...assembly.copies.values()].filter((c) => !c.parent)).toHaveLength(1)
  const box = assemblyBounds(assembly)
  expect(box.max.x + box.min.x).toBeCloseTo(0, 0)
  expect(assembly.eyes.size).toBe(2)
})
