import { describe, expect, test } from 'vitest'
import { colorAt, colorCommand, colorTokens, matchColors, usedColors, writeColor } from './palette'
import { parse } from './parser'

const command = (before: string, after = '') => colorCommand(before + after, before.length)

describe('couleurs écrites dans une ligne', () => {
  test('entre crochets, par nom ou par code', () => {
    expect(colorTokens('R5 : 6 ms, [rouge] 6 ms, [#D13D85] 2 ms')).toEqual([
      { from: 11, to: 18, nameFrom: 12, hex: '#c0392b', bracketed: true },
      { from: 25, to: 34, nameFrom: 26, hex: '#d13d85', bracketed: true },
    ])
  })
  test('sur une ligne « couleur : »', () => {
    expect(colorTokens('Couleur : Vert foncé')).toEqual([
      { from: 10, to: 20, nameFrom: 10, hex: '#2c5e3b', bracketed: false },
    ])
  })
  test('ni les groupes, ni les notes, ni les noms inconnus', () => {
    expect(colorTokens('[1 ms, 1 aug] x6 [12] [rouje]')).toEqual([])
    expect(colorTokens('# yeux [noir]')).toEqual([])
  })
})

describe('commande « / »', () => {
  test('après un espace, une virgule ou une parenthèse', () => {
    expect(command('R5 : 6 ms, /')).toEqual({ from: 11, to: 12, query: '', bracketed: true })
    expect(command('R5 : (/ro', ' 6 ms)')).toEqual({ from: 6, to: 9, query: 'ro', bracketed: true })
    expect(command('6 ms,/vert cl')).toEqual({ from: 5, to: 13, query: 'vert cl', bracketed: true })
  })
  test('crochet déjà ouvert : il est remplacé aussi', () => {
    expect(command('6 ms [/ro', '] 6 ms')).toEqual({ from: 5, to: 10, query: 'ro', bracketed: true })
  })
  test('sur une ligne « couleur : », sans crochets', () => {
    expect(command('couleur : /ro')).toEqual({ from: 10, to: 13, query: 'ro', bracketed: false })
  })
  test('rien collé à un mot, dans une note ou sans « / »', () => {
    expect(command('1/')).toBeNull()
    expect(command('ms/ro')).toBeNull()
    expect(command('# note /ro')).toBeNull()
    expect(command('6 ms ro')).toBeNull()
    expect(command('/ro, 6 ms')).toBeNull()
  })
})

test('la couleur sous le curseur', () => {
  expect(colorAt('6 ms [rouge] 6 ms', 8)?.hex).toBe('#c0392b')
  expect(colorAt('6 ms [rouge] 6 ms', 2)).toBeNull()
})

test('filtre sans accents ni majuscules, début du nom d’abord', () => {
  expect(matchColors('')).toHaveLength(32)
  expect(matchColors('Creme')).toEqual(['crème'])
  expect(matchColors('ro')).toEqual(['rouge', 'rose', 'rose clair'])
  expect(matchColors('fon')).toEqual(['gris foncé', 'vert foncé'])
  expect(matchColors('zzz')).toEqual([])
})

test('couleurs de la pièce : celle de départ d’abord, une fois chacune, par leur nom', () => {
  expect(usedColors('R1 : 6 ms\nR2 : [rouge] 6 ms [#ee9db6] 6 ms\ncouleur : #123456', '#EE9DB6')).toEqual([
    { name: 'rose', hex: '#ee9db6' },
    { name: 'rouge', hex: '#c0392b' },
    { name: '#123456', hex: '#123456' },
  ])
})

test('texte écrit : un espace seulement s’il en manque un', () => {
  expect(writeColor('rouge', true, '')).toBe('[rouge] ')
  expect(writeColor('rouge', true, '6 ms')).toBe('[rouge] ')
  expect(writeColor('rouge', true, ' 6 ms')).toBe('[rouge]')
  expect(writeColor('rouge', true, ', 6 ms')).toBe('[rouge]')
  expect(writeColor('rouge', false, '')).toBe('rouge')
})

test('plusieurs couleurs dans un rang : chaque maille a la sienne', () => {
  const r = parse('R1 : 2 ms, [rouge] 2 ms, [#123456] 2 ms')
  expect(r.diagnostics).toEqual([])
  expect(r.rounds[0].nodes.filter((n) => n.kind === 'color')).toHaveLength(2)
})
