import { describe, expect, test } from 'vitest'
import { count } from './counter'
import { parse } from './parser'
import { buildShape } from './shape'
import type { Shape } from './types'

const shape = (text: string, stuffed: boolean) => buildShape(count(parse(text)), { stuffed })

const BALL = `6 ms dans un cm
6 aug
(1 ms, 1 aug) x6
(2 ms, 1 aug) x6
(3 ms, 1 aug) x6
(4 ms, 1 aug) x6
R7-12 : 36 ms
(4 ms, 1 dim) x6
(3 ms, 1 dim) x6
(2 ms, 1 dim) x6
(1 ms, 1 dim) x6
6 dim
fermer`

const segment = (s: Shape, i: number) =>
  Math.hypot(s.profile[i].r - s.profile[i - 1].r, s.profile[i].y - s.profile[i - 1].y)

describe('pièce non rembourrée', () => {
  test('cylindre : rayon constant, un rang de ms monte de 1', () => {
    const s = shape('6 ms dans un cm\n6 aug\nR3-10 : 12 ms', false)
    for (const p of s.profile.slice(2)) expect(p.r).toBeCloseTo(12 / (2 * Math.PI))
    expect(s.profile[10].y - s.profile[2].y).toBeCloseTo(8)
  })
  test('disque : presque plat', () => {
    const rounds = Array.from({ length: 9 }, (_, i) => `(${i + 1} ms, 1 aug) x6`)
    const s = shape(['6 ms dans un cm', '6 aug', ...rounds].join('\n'), false)
    expect(s.height / s.width).toBeLessThan(0.2)
    expect(s.diagnostics).toEqual([])
  })
  test('les brides sont deux fois plus hautes', () => {
    const s = shape('12 ms\n12 br\n12 mc\n12 db', false)
    expect(segment(s, 2)).toBeCloseTo(2)
    expect(segment(s, 3)).toBeCloseTo(0.3)
    expect(segment(s, 4)).toBeCloseTo(1.5)
  })
})

describe('pièce rembourrée', () => {
  const s = shape(BALL, true)
  test('la boule est ronde', () => {
    expect(s.height / s.width).toBeGreaterThan(0.85)
    expect(s.height / s.width).toBeLessThan(1.15)
  })
  test('la boule est fermée', () => {
    expect(s.profile[0].r).toBeCloseTo(0, 1)
    expect(s.profile.at(-1)!.r).toBeCloseTo(0, 1)
  })
  test('les longueurs entre rangs sont conservées', () => {
    for (let i = 1; i <= 17; i++) expect(segment(s, i)).toBeCloseTo(1, 1)
  })
  test('le rayon ne dépasse pas ce que permet le nombre de mailles', () => {
    for (const p of s.profile) expect(p.r).toBeLessThanOrEqual(36 / (2 * Math.PI) + 0.01)
  })
  test('un tube reste un tube', () => {
    const tube = shape('6 ms dans un cm\n6 aug\nR3-30 : 12 ms\n6 dim\nfermer', true)
    expect(tube.height).toBeGreaterThan(26)
    expect(tube.width).toBeCloseTo((2 * 12) / (2 * Math.PI), 1)
  })
})

describe('mailles', () => {
  test('une par maille comptée, avec rang et couleur', () => {
    const s = shape('6 ms dans un cm\ncouleur : rouge\n6 aug', true)
    expect(s.stitches).toHaveLength(18)
    expect(s.stitches[17]).toMatchObject({ round: 1, color: '#c0392b' })
    expect(s.stitches[0].color).toBeNull()
  })
  test('repères perpendiculaires, normale vers l’extérieur', () => {
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    for (const st of shape(BALL, true).stitches) {
      expect(Math.hypot(...st.up)).toBeCloseTo(1)
      expect(Math.hypot(...st.normal)).toBeCloseTo(1)
      expect(dot(st.up, st.normal)).toBeCloseTo(0)
      expect(dot([st.position[0], 0, st.position[2]], st.normal)).toBeGreaterThanOrEqual(0)
    }
  })
  test('les deux mailles d’une augmentation sont rapprochées', () => {
    const [a, b, c] = shape('6 ms dans un cm\n6 aug', false).stitches.slice(6)
    const gap = (p: typeof a, q: typeof a) => Math.hypot(...p.position.map((v, i) => v - q.position[i]))
    expect(gap(a, b)).toBeLessThan(gap(b, c))
  })
  test('une diminution est plus large qu’une maille voisine', () => {
    const s = shape('12 ms\n1 dim, 10 ms', false).stitches.slice(12)
    expect(s[0].width).toBeGreaterThan(s[1].width)
  })
})

describe('avertissements', () => {
  test('trop d’augmentations : gondole', () => {
    const d = shape('6 ms dans un cm\n6 aug\n12 aug', true).diagnostics
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ line: 3, severity: 'warning' })
    expect(d[0].message).toMatch(/va gondoler/)
  })
  test('trop de diminutions : fronce', () => {
    expect(shape('24 ms\n12 dim', true).diagnostics[0].message).toMatch(/va froncer/)
  })
  test('fermer une grande ouverture', () => {
    expect(shape('24 ms\nfermer', true).diagnostics[0].message).toMatch(/Ouverture large/)
  })
})

describe('robustesse', () => {
  test('pièce vide', () => {
    expect(shape('', true)).toEqual({ stitches: [], profile: [], width: 0, height: 0, depth: 0, diagnostics: [] })
  })
  test.each(['1 ms', '6 ms\n3 dim\n1 dim, 1 ms\n1 dim\nfermer', '6 ms\n12 ms\n1 ms', '300 mc\nR2-9 : 300 mc'])(
    'valeurs finies pour « %s »',
    (text) => {
      for (const stuffed of [true, false]) {
        const s = shape(text, stuffed)
        for (const st of s.stitches) {
          for (const v of [...st.position, ...st.up, ...st.normal, st.width, st.height]) expect(Number.isFinite(v)).toBe(true)
        }
      }
    },
  )
  test('5 000 mailles en moins de 100 ms', () => {
    const text = '50 ms\nR2-100 : 50 ms'
    shape(text, true)
    const start = performance.now()
    expect(shape(text, true).stitches).toHaveLength(5000)
    expect(performance.now() - start).toBeLessThan(100)
  })
})
