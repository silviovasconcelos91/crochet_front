import { describe, expect, test } from 'vitest'
import { parse } from './parser'
import type { Node } from './types'

const st = (count: number, type = 'ms', mode = 'single') => ({ kind: 'stitch', type, mode, count }) as Node
const aug = (n: number) => st(n, 'ms', 'aug')
const dim = (n: number) => st(n, 'ms', 'dim')
const ring: Node = { kind: 'ring' }

const nodes = (line: string) => {
  const r = parse(line)
  expect(r.diagnostics).toEqual([])
  return r.rounds[0].nodes
}

describe('formes de la syntaxe', () => {
  test.each<[string, Node[]]>([
    ['R1 : 6 ms dans un cm', [st(6), ring]],
    ['R1 : cm 6 ms', [ring, st(6)]],
    ['R1 : 6 ms dans un cercle magique', [st(6), ring]],
    ['R2 : 6 aug', [aug(6)]],
    ['ms', [st(1)]],
    ['18 ms', [st(18)]],
    ['6ms', [st(6)]],
    ['2 db, 3 br, 1 mc, 1 dim', [st(2, 'db'), st(3, 'br'), st(1, 'mc'), dim(1)]],
    ['2 demi-brides, 3 brides, 1 maille coulée', [st(2, 'db'), st(3, 'br'), st(1, 'mc')]],
    ['3 mailles serrées, 2 augmentations, 1 diminution', [st(3), aug(2), dim(1)]],
    ['(1 ms, 1 aug) x6', [{ kind: 'repeat', body: [st(1), aug(1)], times: 6 }]],
    ['[1 ms, 1 aug] x 6', [{ kind: 'repeat', body: [st(1), aug(1)], times: 6 }]],
    ['*1 ms, 1 aug* x6', [{ kind: 'repeat', body: [st(1), aug(1)], times: 6 }]],
    ['(1 ms, 1 aug) 6 fois', [{ kind: 'repeat', body: [st(1), aug(1)], times: 6 }]],
    ['6 x (1 ms, 1 aug)', [{ kind: 'repeat', body: [st(1), aug(1)], times: 6 }]],
    ['aug x6', [{ kind: 'repeat', body: [aug(1)], times: 6 }]],
    ['ms tout le tour', [{ kind: 'all', body: [st(1)] }]],
    ['1 ms dans chaque maille', [{ kind: 'all', body: [st(1)] }]],
    ['2 ms dans chaque maille', [{ kind: 'all', body: [aug(1)] }]],
    ['(1 ms, 1 dim) tout le tour', [{ kind: 'all', body: [st(1), dim(1)] }]],
    ['2 ms dans la même maille', [aug(1)]],
    ['2 ms ensemble', [dim(1)]],
    ['1 ms dans les 5 mailles suivantes', [st(5)]],
    ['3 ms, [rouge] 3 ms', [st(3), { kind: 'color', color: '#c0392b' }, st(3)]],
    ['1 ml, 6 ms', [st(6)]],
  ])('%s', (line, expected) => {
    expect(nodes(line)).toEqual(expected)
  })

  test('tolère casse, espaces et accents', () => {
    expect(nodes('  RANG 2:3 MS ,1 AUG  ')).toEqual([st(3), aug(1)])
  })

  test('lit × , tirets longs et espaces insécables', () => {
    const r = parse('R4–7 :\u00a0(1 ms, 1 aug) ×\u202f6')
    expect(r.diagnostics).toEqual([])
    expect(r.rounds[0]).toMatchObject({ first: 4, last: 7, nodes: [{ kind: 'repeat', times: 6 }] })
  })
})

describe('numéros de rang', () => {
  test.each([
    ['R4-7 : 18 ms', 4, 7],
    ['R4 à R7 : 18 ms', 4, 7],
    ['Tours 4 à 7 : 18 ms', 4, 7],
    ['T4 : 18 ms', 4, 4],
    ['Rang 4 : 18 ms', 4, 4],
    ['R4 - 18 ms', 4, 4],
  ])('%s', (line, first, last) => {
    expect(parse(line).rounds[0]).toMatchObject({ first, last, nodes: [st(18)] })
  })

  test('numérote les lignes sans numéro', () => {
    expect(parse('6 ms dans un cm\n6 aug').rounds.map((r) => r.first)).toEqual([1, 2])
  })
})

describe('compte déclaré', () => {
  test.each(['6 aug (12)', '6 aug [12]', '6 aug (12 ms)', '6 aug (12 mailles)'])('%s', (line) => {
    expect(parse(line).rounds[0]).toMatchObject({ declared: 12, nodes: [aug(6)] })
  })
  test('« cm (6 ms) » reste un groupe de mailles', () => {
    expect(parse('cm (6 ms)').rounds[0].declared).toBeNull()
  })
})

describe('lignes spéciales', () => {
  test('« couleur : » vaut pour la suite', () => {
    const r = parse('couleur : bleu\nR1 : 6 ms')
    expect(r.diagnostics).toEqual([])
    expect(r.rounds[0].nodes).toEqual([{ kind: 'color', color: '#2f6db5' }, st(6)])
  })
  test('notes et lignes vides ignorées', () => {
    expect(parse('# Tête\n\n')).toEqual({ rounds: [], closed: false, diagnostics: [] })
  })
  test('« cercle magique » seul ne crée pas de rang', () => {
    const r = parse('cercle magique\nR1 : 6 ms')
    expect(r.diagnostics).toEqual([])
    expect(r.rounds).toHaveLength(1)
  })
  test('fermer', () => {
    expect(parse('R1 : 6 ms\nfermer')).toMatchObject({ closed: true, diagnostics: [] })
  })
  test('un rang après « fermer » est signalé', () => {
    const r = parse('fermer\nR1 : 6 ms')
    expect(r.closed).toBe(false)
    expect(r.diagnostics[0].severity).toBe('warning')
  })
})

describe('erreurs', () => {
  test('mot inconnu : position et suggestion', () => {
    const text = 'R1 : 6 ms\nR2 : 6 agu'
    const r = parse(text)
    expect(r.rounds[1].unreadable).toBe(true)
    expect(r.diagnostics).toHaveLength(1)
    const d = r.diagnostics[0]
    expect(d).toMatchObject({ line: 2, severity: 'error' })
    expect(text.slice(d.from, d.to)).toBe('agu')
    expect(d.message).toBe('Mot inconnu : « agu ». Tu voulais dire « aug » ?')
  })
  test('couleur inconnue', () => {
    expect(parse('couleur : rouje').diagnostics[0].message).toBe(
      'Couleur inconnue : « rouje ». Tu voulais dire « rouge » ?',
    )
  })
  test.each(['', 'R', 'R3', 'R3 :', 'R3 : (', 'R3 : (1 ms, 1 a', 'R3 : 6', 'R3 : (1 ms) x', 'R3 : *', 'R3 : [', ')', 'x', 'R3 : 1 ms)'])(
    'ligne à moitié tapée « %s » : pas de plantage',
    (line) => {
      for (const r of parse(line).rounds) expect(r.unreadable).toBe(true)
    },
  )
  test.each(['(1 ms) x100000', 'R1-99999 : 6 ms', '99999999999999999999 ms', '0 ms', 'R7-4 : 6 ms'])(
    'nombre hors limite « %s »',
    (line) => {
      const r = parse(line)
      expect(r.rounds[0].unreadable).toBe(true)
      expect(r.diagnostics).toHaveLength(1)
    },
  )
  test('parenthèses très imbriquées : pas de plantage', () => {
    expect(parse('('.repeat(50000)).diagnostics).toHaveLength(1)
  })
})
