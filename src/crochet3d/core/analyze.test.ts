import { expect, test } from 'vitest'
import { analyze } from './analyze'

test('réunit les messages dans l’ordre des lignes et les comptes par ligne', () => {
  const a = analyze('6 ms dans un cm\n7 ms\nR3-4 : 7 ms\n6 agu', { stuffed: true })
  expect(a.diagnostics.map((d) => d.line)).toEqual([2, 4])
  expect(a.counts.get(1)).toEqual({ total: 6, hasError: false })
  expect(a.counts.get(2)).toEqual({ total: 7, hasError: true })
  expect(a.counts.get(3)).toEqual({ total: 7, hasError: false })
  expect(a.counts.has(4)).toBe(false)
  expect(a.shape.stitches).toHaveLength(27)
})

test('ligne, couleur et erreur de chaque rang dessiné', () => {
  const a = analyze('6 ms dans un cm\nR2-3 : 6 ms', { stuffed: true })
  expect(a.rounds.map((r) => r.line)).toEqual([1, 2, 2])
})
