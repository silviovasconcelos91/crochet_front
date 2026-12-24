import { describe, expect, it } from 'vitest'
import { FREE } from '../core/placement'
import { createBear } from './bear.fixture'
import { createSettings, isUnknownModel, readModel, writeModel, type Model3d } from './project'

const model = (): Model3d => {
  const { stitchWidthMm, pieces, eyes } = createBear()
  return { stitchWidthMm, eyes, pieces: pieces.map(({ id, color, stuffed, flattened, pinched, copies }) => ({ id, color, stuffed, flattened, pinched, copies })) }
}

describe('model3d', () => {
  it('relit ce qu’il a écrit', () => {
    const json = writeModel(model())!
    const read = readModel(json, 6)
    expect(writeModel(read)).toBe(json)
    expect(read.eyes).toHaveLength(2)
    expect(json.length).toBeLessThan(5000)
  })
  it('n’écrit rien tant que rien n’est réglé', () => {
    expect(writeModel(readModel(null, 3))).toBeNull()
    const changed = readModel(null, 3)
    changed.pieces[1] = { ...changed.pieces[1], stuffed: false }
    expect(writeModel(changed)).not.toBeNull()
  })
  it('donne une pièce par étape, même si le nombre d’étapes a changé', () => {
    const json = writeModel(model())
    expect(readModel(json, 8).pieces).toHaveLength(8)
    expect(readModel(json, 2).pieces).toHaveLength(2)
    expect(readModel(json, 1).eyes).toEqual([])
  })
  it('contenu abîmé ou plus récent : réglages par défaut, et on le sait', () => {
    for (const json of ['zut', '{}', '[]', '{"version":2,"pieces":[]}', 'null']) {
      expect(readModel(json, 1).pieces[0]).toMatchObject({ stuffed: true, copies: [{ placement: FREE }] })
      expect(isUnknownModel(json)).toBe(true)
    }
    expect(isUnknownModel(null)).toBe(false)
    expect(isUnknownModel(writeModel(model()))).toBe(false)
  })
  it('identifiants en double et valeurs folles', () => {
    const piece = { ...createSettings(), color: 'javascript:', copies: [{ id: 'a', placement: { round: -4, rotation: [0, 0, 0, 0] } }, { id: 'a' }] }
    const read = readModel(JSON.stringify({ version: 1, stitchWidthMm: 1e9, pieces: [piece, piece], eyes: [{ id: 'x', parent: 'nope', round: 1, angle: 1 }] }), 2)
    const ids = read.pieces.flatMap((p) => p.copies.map((c) => c.id))
    expect(new Set(ids).size).toBe(4)
    expect(read.pieces[0].id).not.toBe(read.pieces[1].id)
    expect(read).toMatchObject({ stitchWidthMm: 5, eyes: [] })
    expect(read.pieces[0]).toMatchObject({ color: '#ee9db6' })
    expect(read.pieces[0].copies[0].placement).toMatchObject({ round: 0, rotation: [0, 0, 0, 1] })
  })
})
