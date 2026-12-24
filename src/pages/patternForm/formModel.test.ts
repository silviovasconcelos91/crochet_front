import { describe, expect, it } from 'vitest'
import type { Pattern } from '../../api/types'
import { completeDraft, emptyForm, emptyStep, parseHookSize, toFormValues, toPatternInput, validateHookSize } from './formModel'

describe('formModel', () => {
  it('convertit les champs vides en null et trim les textes', () => {
    const values = {
      ...emptyForm(),
      title: '  Lapin ',
      hookSizeMm: '3,5',
      steps: [{ ...emptyStep(), title: ' Tête ', rows: [{ number: ' 1 ', value: ' 6ms ' }] }],
    }
    expect(toPatternInput(values)).toEqual({
      title: 'Lapin',
      description: null,
      hookSizeMm: 3.5,
      yarn: null,
      sourceUrl: null,
      imageUrl: null,
      visibility: 'PRIVATE',
      model3d: null,
      steps: [{ title: 'Tête', rows: [{ number: '1', value: '6ms' }] }],
    })
  })

  it('pré-remplit depuis un pattern (null → "", point → virgule)', () => {
    const pattern = {
      id: 1, title: 'Lapin', description: null, hookSizeMm: 3.5, yarn: 'Coton', sourceUrl: null, imageUrl: null,
      createdAt: '', updatedAt: '', progress: null, visibility: 'PUBLIC', author: { username: 'ana' }, mine: true,
      steps: [{ title: 'Tête', rows: [{ number: '1', value: '6ms' }] }],
    } satisfies Pattern
    expect(toFormValues(pattern)).toMatchObject({ description: '', hookSizeMm: '3,5', yarn: 'Coton', sourceUrl: '', visibility: 'PUBLIC' })
  })

  it('complète un brouillon d’avant la 3D', () => {
    const old = JSON.parse('{"title":"Ancien","steps":[{"title":"Tête","rows":[{"number":"1","value":"6ms"}]}]}')
    const values = completeDraft(old, emptyForm())
    expect(values).toMatchObject({ title: 'Ancien', eyes: [], steps: [{ title: 'Tête', piece: { stuffed: true } }] })
    const settled = { ...emptyForm(), steps: [{ ...emptyStep(), piece: { ...emptyStep().piece, color: '#123456' } }] }
    expect(completeDraft(old, settled).steps[0].piece.color).toBe('#123456')
    expect(completeDraft({ steps: [] }, emptyForm()).steps).toHaveLength(1)
  })

  it('parse et valide la taille du crochet', () => {
    expect(parseHookSize('')).toBeNull()
    expect(parseHookSize('4')).toBe(4)
    expect(parseHookSize('2,25')).toBe(2.25)
    expect(validateHookSize('')).toBe(true)
    expect(validateHookSize('99,99')).toBe(true)
    expect(validateHookSize('3,555')).toBe('Nombre positif, 2 décimales max (ex : 3,5)')
    expect(validateHookSize('100')).toBe('Nombre positif, 2 décimales max (ex : 3,5)')
    expect(validateHookSize('abc')).toBe('Nombre positif, 2 décimales max (ex : 3,5)')
    expect(validateHookSize('0')).toBe('Doit être supérieur à 0')
  })
})
