import { describe, expect, test } from 'vitest'
import { analyze } from './analyze'
import { parse } from './parser'

const run = (text: string) => {
  const a = analyze(text, { stuffed: true })
  return { counts: a.rounds.map((r) => r.stitches.length), messages: a.diagnostics.map((d) => d.message) }
}
const R6 = '6 ms dans un cm\n'
const R12 = `${R6}6 aug\n`

describe('« dans la maille suivante »', () => {
  test.each([
    [`${R6}(1 ms dans la maille suivante, 2 ms dans la maille suivante) tout le tour`, [6, 9]],
    [`${R6}2 ms dans les 6 mailles suivantes`, [6, 12]],
    [`${R6}6 ms dans les 6 mailles suivantes`, [6, 6]],
    [`${R6}6 aug dans les 6 mailles suivantes`, [6, 12]],
    [`${R6}1 aug dans les 6 mailles suivantes`, [6, 12]],
    [`${R6}2 ms dans la même maille x6`, [6, 12]],
    [`${R12}2 ms ensemble x6`, [6, 12, 6]],
    [`${R12}(1 ms, 1 aug) x 6 fois`, [6, 12, 18]],
  ])('%s', (text, counts) => {
    expect(run(text)).toEqual({ counts, messages: [] })
  })
  test.each(['3 ms dans la maille suivante', '3 ms dans les 6 mailles suivantes', '3 aug dans chaque maille'])(
    '%s : refusé avec un message',
    (line) => {
      expect(run(R6 + line).messages).toHaveLength(1)
    },
  )
})

describe('cercle magique sans mailles', () => {
  test('« cercle magique (6) » fait 6 mailles', () => {
    expect(run('cercle magique (6)\n6 aug (12)')).toEqual({ counts: [6, 12], messages: [] })
  })
  test('rang numéroté sans nombre : message sur la bonne ligne', () => {
    const d = analyze('R1 : cercle magique\nR2 : 6 ms', { stuffed: true }).diagnostics
    expect(d.map((x) => [x.line, x.message])).toEqual([
      [1, 'Combien de mailles dans le cercle ? Écris par exemple « 6 ms dans un cm ».'],
    ])
  })
})

describe('« tout le tour » sans parenthèses', () => {
  test('prévient quand la suite entière était sans doute visée', () => {
    expect(run(`${R6}1 ms, 1 aug tout le tour`).messages[0]).toMatch(/ne répète que la dernière maille/)
  })
  test('reste muet quand c’est clair', () => {
    expect(run(`${R6}3 ms, ms tout le tour`).messages).toEqual([])
    expect(run(`${R6}aug tout le tour`).messages).toEqual([])
  })
})

describe('phrases au milieu du pattern', () => {
  test('ne prennent pas de numéro de rang', () => {
    expect(parse('Tête\n6 ms dans un cm\n6 aug').rounds.map((r) => r.first)).toEqual([1, 2])
  })
  test('ne masquent pas les erreurs de compte', () => {
    expect(run('R1 : 6 ms dans un cm\nR2 : 6 aug\nRembourrer\nR3 : 11 ms').messages).toEqual([
      'Mot inconnu : « Rembourrer ». Pour une note, commence la ligne par « # ».',
      'Il reste 1 maille non travaillée (12 disponibles, 11 utilisées).',
    ])
  })
})

describe('maille coulée de fermeture du tour', () => {
  test.each([
    ['1 ml, 6 ms dans un cm, 1 mc (6)\n1 ml, 6 aug, 1 mc (12)', [6, 12]],
    ['6 ms dans un cm, 1 mc\naug tout le tour, 1 mc', [6, 12]],
    ['6 ms dans un cm, 1 mc dans la première maille\n6 aug, 1 mc pour fermer le tour', [6, 12]],
  ])('%s : pas comptée', (text, counts) => {
    expect(run(text)).toEqual({ counts, messages: [] })
  })
  test('comptée quand elle travaille une maille', () => {
    expect(run(`${R6}5 ms, 1 mc`)).toEqual({ counts: [6, 6], messages: [] })
  })
})

describe('messages', () => {
  test('jamais le même mot en suggestion', () => {
    expect(run('6 mailles').messages[0]).toBe('Précise le type de maille, par exemple « ms ».')
    expect(run('6 ms rouge').messages[0]).toBe('Pour changer de couleur, écris « [rouge] » ou tape « / ».')
  })
  test('chaînette au milieu d’un rang : signalée', () => {
    expect(run(`${R6}(1 ms, 2 ml) x6`).messages).toEqual(['Les mailles en l’air au milieu d’un rang ne sont pas dessinées.'])
  })
})
