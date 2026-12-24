import { describe, expect, test } from 'vitest'
import { count } from './counter'
import { parse } from './parser'
import { buildShape, type ShapeOptions } from './shape'
import { locateOnSurface, surfaceAt, surfaceEnd } from './surface'

const shape = (text: string, options: Partial<ShapeOptions> = {}) =>
  buildShape(count(parse(text)), { stuffed: true, flattened: false, pinched: false, ...options })

const TUBE = '6 ms dans un cm\n6 aug\nR3-12 : 12 ms'
const BALL = '6 ms\n6 aug\n(1 ms, 1 aug) x6\nR4-6 : 18 ms\n(1 ms, 1 dim) x6\n6 dim\nfermer'

const perimeter = (a: number, b: number) => {
  let total = 0
  const n = 2000
  for (let i = 0; i < n; i++) {
    const [p, q] = [(i / n) * 2 * Math.PI, ((i + 1) / n) * 2 * Math.PI]
    total += Math.hypot(a * (Math.cos(p) - Math.cos(q)), b * (Math.sin(p) - Math.sin(q)))
  }
  return total
}

describe('sections ovales', () => {
  test('sans réglage, les rangs sont ronds', () => {
    for (const p of shape(TUBE).profile) expect(p.a).toBe(p.b)
  })
  test('aplatie : mince, plus large, même tour', () => {
    const p = shape(TUBE, { flattened: true }).profile[8]
    expect(p.b).toBeLessThan(0.6)
    expect(perimeter(p.a, p.b) / 12).toBeCloseTo(1, 1)
  })
  test('pincée : plate en haut, ronde en bas, même tour', () => {
    const { profile } = shape(TUBE, { pinched: true })
    expect(profile[5].a).toBeCloseTo(profile[5].b)
    const end = profile.at(-1)!
    expect(end.b).toBeLessThan(0.4)
    expect(perimeter(end.a, end.b) / 12).toBeCloseTo(1, 1)
  })
  test('mailles réparties à pas égal sur l’ovale', () => {
    const s = shape(TUBE, { flattened: true })
    const last = s.stitches.filter((x) => x.round === 10)
    for (const st of last) expect(st.width).toBeCloseTo(1, 1)
  })
  test('repères orthogonaux et finis', () => {
    for (const options of [{ flattened: true }, { pinched: true }, { flattened: true, pinched: true }]) {
      for (const text of [TUBE, BALL, '1 ms', '6 ms\nfermer']) {
        for (const st of shape(text, options).stitches) {
          const dot = st.up.reduce((sum, v, i) => sum + v * st.normal[i], 0)
          expect(dot).toBeCloseTo(0)
          expect(Math.hypot(...st.normal)).toBeCloseTo(1)
          expect(st.position.every(Number.isFinite)).toBe(true)
        }
      }
    }
  })
  test('largeur et épaisseur', () => {
    const s = shape(TUBE, { flattened: true })
    expect(s.depth).toBeLessThan(1.3)
    expect(s.width).toBeGreaterThan(5)
  })
})

describe('surface', () => {
  test('sur le côté, la normale sort de la pièce', () => {
    const { position, normal } = surfaceAt(shape(TUBE), 7, 0)
    expect(position[0]).toBeCloseTo(12 / (2 * Math.PI), 1)
    expect(normal[0]).toBeCloseTo(1, 1)
  })
  test('au départ elle regarde vers le bas, au bout vers le haut', () => {
    const s = shape(BALL)
    expect(surfaceAt(s, 0, 0).normal[1]).toBeLessThan(-0.8)
    expect(surfaceAt(s, surfaceEnd(s), 0).normal[1]).toBeGreaterThan(0.8)
  })
  test('le bout d’une pièce ouverte est le centre de l’ouverture', () => {
    const s = shape(TUBE)
    const { position, normal } = surfaceAt(s, surfaceEnd(s), 1)
    expect(position[0]).toBeCloseTo(0)
    expect(position[1]).toBeCloseTo(s.profile.at(-1)!.y)
    expect(normal[1]).toBeCloseTo(1)
  })
  test.each([{}, { flattened: true }, { pinched: true }])('retrouve le rang et l’angle d’un point %o', (options) => {
    const s = shape(TUBE, options)
    for (const [round, angle] of [[4.3, 1], [8.5, -2], [6.7, 3]]) {
      const found = locateOnSurface(s, surfaceAt(s, round, angle).position)
      expect(found.round).toBeCloseTo(round, 1)
      expect(Math.cos(found.angle - angle)).toBeCloseTo(1, 1)
    }
  })
  test('hors limites : ramené au bord', () => {
    const s = shape(TUBE)
    expect(surfaceAt(s, 999, 0)).toEqual(surfaceAt(s, surfaceEnd(s), 0))
    expect(surfaceAt(s, -5, 0)).toEqual(surfaceAt(s, 0, 0))
  })
  test('pièce vide : pas de plantage', () => {
    expect(surfaceAt(shape(''), 3, 0).position).toEqual([0, 0, 0])
    expect(locateOnSurface(shape(''), [1, 2, 3])).toEqual({ round: 0, angle: 0 })
  })
})
