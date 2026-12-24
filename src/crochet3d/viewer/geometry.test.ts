import { expect, test } from 'vitest'
import { analyze } from '../core/analyze'
import { edgeGeometry, liningGeometry, skinGeometry } from './geometry'

test('la doublure reste sous les mailles d’une pièce aplatie', () => {
  const { shape, rounds } = analyze('6 ms\n6 aug\nR3-8 : 12 ms', { stuffed: false, flattened: true })
  const g = liningGeometry(shape.profile, rounds.map(() => '#ffffff'))
  g.computeBoundingBox()
  expect(g.boundingBox!.max.z).toBeLessThan(shape.depth / 2)
  expect(g.boundingBox!.max.x).toBeLessThan(shape.width / 2)
})

test('la peau suit la section et ferme l’ouverture', () => {
  const { shape } = analyze('6 ms\n6 aug\nR3-8 : 12 ms', { stuffed: false, flattened: true })
  const g = skinGeometry(shape.profile)
  g.computeBoundingBox()
  expect(g.boundingBox!.max.x).toBeCloseTo(shape.width / 2, 1)
  expect(g.boundingBox!.max.z).toBeCloseTo(shape.depth / 2, 1)
})

test('le contour d’un rang passe juste devant les mailles', () => {
  const { shape } = analyze('6 ms\n6 aug\nR3-8 : 12 ms', { stuffed: false, flattened: true })
  const g = edgeGeometry(shape.profile, 5)!
  g.computeBoundingBox()
  const { a, b, y } = shape.profile[5]
  expect(g.boundingBox!.max.x).toBeGreaterThan(a + 0.3)
  expect(g.boundingBox!.max.x).toBeLessThan(a + 0.7)
  expect(g.boundingBox!.max.z).toBeGreaterThan(b + 0.3)
  expect((g.boundingBox!.max.y + g.boundingBox!.min.y) / 2).toBeCloseTo(y, 1)
})

test('pas de contour autour d’un point', () => {
  expect(edgeGeometry([{ r: 0, a: 0, b: 0, y: 0 }, { r: 1, a: 1, b: 1, y: 0 }], 0)).toBeNull()
})
