import { describe, expect, test } from 'vitest'
import { count } from './counter'
import { MAX_STITCHES } from './limits'
import { parse } from './parser'

const run = (text: string) => {
  const parsed = parse(text)
  const counted = count(parsed)
  return {
    counts: counted.rounds.map((r) => r.stitches.length),
    messages: [...parsed.diagnostics, ...counted.diagnostics].map((d) => d.message),
    counted,
  }
}

const BALL = `R1 : 6 ms dans un cm (6)
R2 : 6 aug (12)
R3 : (1 ms, 1 aug) x6 (18)
R4-6 : 18 ms (18)
R7 : (1 ms, 1 dim) x6 (12)
R8 : 6 dim (6)
fermer`

describe('comptes', () => {
  test('boule complète', () => {
    const r = run(BALL)
    expect(r.counts).toEqual([6, 12, 18, 18, 18, 18, 12, 6])
    expect(r.messages).toEqual([])
    expect(r.counted.closed).toBe(true)
  })
  test('« tout le tour » suit le rang précédent', () => {
    expect(run('6 ms dans un cm\naug x6\n3 ms, ms tout le tour').counts).toEqual([6, 12, 12])
    expect(run('6 ms dans un cm\n2 ms dans chaque maille\n(1 ms, 1 aug) tout le tour').counts).toEqual([6, 12, 18])
  })
  test('la couleur dure jusqu’au changement suivant', () => {
    const { counted } = run('6 ms dans un cm\n3 ms, [rouge] 3 ms\n6 ms')
    expect(counted.rounds[0].stitches[0].color).toBeNull()
    expect(counted.rounds[1].stitches.map((s) => s.color)).toEqual([null, null, null, '#c0392b', '#c0392b', '#c0392b'])
    expect(counted.rounds[2].stitches[0].color).toBe('#c0392b')
  })
})

describe('erreurs de compte', () => {
  test('mailles en trop : le rang garde ce qu’il produit', () => {
    const r = run('6 ms dans un cm\n6 aug\n(1 ms, 1 aug) x5')
    expect(r.counts).toEqual([6, 12, 15])
    expect(r.messages).toEqual(['Il reste 2 mailles non travaillées (12 disponibles, 10 utilisées).'])
    expect(r.counted.rounds[2].hasError).toBe(true)
  })
  test('mailles manquantes', () => {
    expect(run('6 ms dans un cm\n7 ms').messages).toEqual(['Il manque 1 maille (6 disponibles, 7 utilisées).'])
  })
  test('« tout le tour » qui ne tombe pas juste', () => {
    expect(run('7 ms dans un cm\n(1 ms, 1 aug) tout le tour').messages).toEqual([
      'Il reste 1 maille non travaillée (7 disponibles, 6 utilisées).',
    ])
  })
  test('compte déclaré faux', () => {
    expect(run('6 ms dans un cm\n6 aug (11)').messages).toEqual(['Compte annoncé : 11, compte calculé : 12.'])
  })
  test('une plage fausse n’est signalée qu’une fois', () => {
    expect(run('6 ms dans un cm\nR2-5 : 6 ms (7)').messages).toHaveLength(1)
  })
  test('rang sauté ou répété', () => {
    expect(run('R1 : 6 ms\nR3 : 6 ms').messages).toEqual(['Rang 2 attendu, rang 3 trouvé.'])
    expect(run('R1 : 6 ms\nR1 : 6 ms').messages).toEqual(['Rang 2 attendu, rang 1 trouvé.'])
  })
  test('après un rang illisible, pas d’erreur en cascade', () => {
    const r = run('R1 : 6 ms\nR2 : 6 agu\nR3 : (1 ms, 1 aug) x6')
    expect(r.counts).toEqual([6, 18])
    expect(r.messages).toHaveLength(1)
  })
  test('cercle magique ailleurs qu’au début', () => {
    expect(run('6 ms\n6 ms dans un cm').messages[0]).toBe('Le cercle magique va seulement au premier rang.')
  })
})

describe('limites', () => {
  test('répétitions imbriquées géantes : arrêt rapide et message', () => {
    const r = run('((((1 ms) x1000) x1000) x1000) x1000')
    expect(r.counts[0]).toBeLessThanOrEqual(1000)
    expect(r.messages[0]).toMatch(/Trop de mailles/)
  })
  test('ouvrage géant', () => {
    const r = run('900 ms\nR2-500 : 900 ms')
    expect(r.counts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(MAX_STITCHES)
    expect(r.messages.at(-1)).toMatch(/Ouvrage trop grand/)
  })
})
