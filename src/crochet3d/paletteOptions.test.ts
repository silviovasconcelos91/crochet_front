import { describe, expect, it } from 'vitest'
import { commandIn, paletteOptions } from './paletteOptions'

const labels = (query: string, used = [{ name: 'rose', hex: '#ee9db6' }]) => paletteOptions(query, used).map((o) => o.label)

describe('paletteOptions', () => {
  it('commence par les couleurs de la pièce, sans doublon, et finit par la couleur libre', () => {
    const all = labels('')
    expect(all[0]).toBe('rose')
    expect(all.filter((l) => l === 'rose')).toHaveLength(1)
    expect(all.at(-1)).toBe('Autre couleur…')
    expect(all).toHaveLength(33)
  })
  it('filtre', () => {
    expect(labels('rou')).toEqual(['rouge', 'Autre couleur…'])
    expect(labels('autre')).toEqual(['Autre couleur…'])
    expect(labels('zzz')).toEqual([])
  })
  it('garde les couleurs libres déjà utilisées tant qu’on ne filtre pas', () => {
    const used = [{ name: '#123456', hex: '#123456' }]
    expect(labels('', used)[0]).toBe('#123456')
    expect(labels('ro', used)[0]).toBe('rouge')
  })
})

it('commandIn : cherche sur la ligne du curseur et rend des positions dans tout le texte', () => {
  expect(commandIn('6 ms,\n/ro', 9)).toEqual({ from: 6, to: 9, query: 'ro', bracketed: true })
  expect(commandIn('6 ms /ro\n6 ms', 13)).toBeNull()
  // Un « / » suivi d'un espace est de la ponctuation.
  expect(commandIn('3 ms / ', 7)).toBeNull()
  expect(commandIn('1 ms / b', 8)).toBeNull()
})
