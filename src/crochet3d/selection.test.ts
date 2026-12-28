import { describe, expect, it } from 'vitest'
import { gesture, stitchPlace, type Tool } from './selection'
import { analyzeStep } from './steps'

const { analysis } = analyzeStep(
  ['6 ms dans un cm', '6 aug', '12 ms', '(1 ms, 1 aug) x6', '18 ms'].map((value, i) => ({ number: String(i + 1), value })),
)
const starts = [0, 6, 18, 30, 48]
const at = (round: number, stitch: number) => starts[round - 1] + stitch
const run = (tool: Tool, from: number, to = from, before: number[] = []) =>
  [...gesture(analysis.rounds, tool, new Set(before), from, to)].sort((a, b) => a - b)

describe('sélection', () => {
  it('maille : ajoute, puis enlève', () => {
    expect(run('stitch', at(3, 4))).toEqual([at(3, 4)])
    expect(run('stitch', at(3, 4), at(3, 4), [at(3, 4), at(3, 5)])).toEqual([at(3, 5)])
  })

  it('maille : une augmentation va d’un bloc', () => {
    expect(run('stitch', at(2, 3))).toEqual([at(2, 2), at(2, 3)])
    expect(run('stitch', at(2, 2), at(2, 2), [at(2, 2), at(2, 3)])).toEqual([])
  })

  it('zone : le rectangle entre deux mailles, ajouté au reste', () => {
    expect(run('zone', at(3, 2), at(3, 4), [0])).toEqual([0, at(3, 2), at(3, 3), at(3, 4)])
    expect(run('zone', at(3, 4), at(3, 2))).toEqual([at(3, 2), at(3, 3), at(3, 4)])
  })

  it('zone : passe par le côté le plus court, à cheval sur le début du tour', () => {
    expect(run('zone', at(3, 11), at(3, 1))).toEqual([at(3, 0), at(3, 1), at(3, 11)])
  })

  it('zone : suit les mailles entre des rangs de tailles différentes', () => {
    const picked = run('zone', at(3, 0), at(5, 5))
    expect(picked.map((i) => stitchPlace(analysis.rounds, i).round)).toEqual(expect.arrayContaining([2, 3, 4]))
    expect(picked).toContain(at(5, 0))
    expect(picked).not.toContain(at(5, 9))
    expect(picked).not.toContain(at(3, 7))
  })

  it('zone : une seule maille de large touche tous les rangs traversés', () => {
    const rounds = run('zone', at(5, 7), at(1, 2)).map((i) => stitchPlace(analysis.rounds, i).round)
    expect(new Set(rounds)).toEqual(new Set([0, 1, 2, 3, 4]))
  })

  it('rang : ajoute ou enlève le tour ; glisser ajoute les tours traversés', () => {
    const third = Array.from({ length: 12 }, (_, i) => at(3, i))
    expect(run('round', at(3, 4))).toEqual(third)
    expect(run('round', at(3, 4), at(3, 8), third)).toEqual([])
    expect(run('round', at(3, 4), at(3, 8), [at(3, 1)])).toEqual(third)
    expect(run('round', at(4, 4), at(2, 8))).toHaveLength(12 + 12 + 18)
  })
})
