import { describe, expect, it } from 'vitest'
import { analyzeStep, undrawnRows } from './steps'

const row = (number: string, value: string) => ({ number, value })
const totals = (a: ReturnType<typeof analyzeStep>) => a.rows.map((r) => r.total)
const messages = (a: ReturnType<typeof analyzeStep>) => a.rows.map((r) => r.messages.map((m) => m.message))

describe('analyzeStep', () => {
  it('compte les mailles de chaque rang', () => {
    const a = analyzeStep([row('1', '6ms dans cercle (6)'), row('2', '6aug (12)'), row('3-5', '12ms (12)')])
    expect(totals(a)).toEqual([6, 12, 12])
    expect(a.analysis.rounds).toHaveLength(5)
    expect(messages(a)).toEqual([[], [], []])
  })

  it('lit un rang sur plusieurs lignes comme une seule', () => {
    const a = analyzeStep([row('1', '3ms,\n[rouge]\n3ms'), row('2', '6aug')])
    expect(totals(a)).toEqual([6, 12])
    expect(messages(a)).toEqual([[], []])
  })

  it('accepte une étape qui ne commence pas au rang 1 et des numéros libres', () => {
    expect(messages(analyzeStep([row('20', '6ms'), row('21', '6aug')]))).toEqual([[], []])
    const free = analyzeStep([row('1', '6ms'), row('2 bis', '6aug'), row('Rang 3', '12ms'), row('', '12ms')])
    expect(totals(free)).toEqual([6, 12, 12, 12])
    expect(messages(free)).toEqual([[], [], [], []])
  })

  it('signale un numéro sauté', () => {
    expect(messages(analyzeStep([row('1', '6ms'), row('3', '6aug')]))[1]).toEqual(['Rang 2 attendu, rang 3 trouvé.'])
  })

  it('met chaque remarque sur son rang et continue après un rang incompris', () => {
    const a = analyzeStep([row('1', '6ms'), row('2', 'broder les yeux'), row('3', ''), row('4', '6aug')])
    expect(totals(a)).toEqual([6, null, null, 12])
    expect(a.rows[1].messages[0].message).toContain('Mot inconnu')
    expect(undrawnRows(a)).toEqual([1])
  })

  it('« fermer » ne dessine pas de rang mais n’est pas une erreur', () => {
    const a = analyzeStep([row('1', '6ms'), row('2', 'fermer')])
    expect(undrawnRows(a)).toEqual([])
    expect(a.rows[1].messages).toEqual([])
  })

  it('« couleur : rouge » dans un rang numéroté, seule ou avec des mailles', () => {
    const alone = analyzeStep([row('1', '6ms'), row('2', 'couleur : rouge'), row('3', '6aug')])
    expect(messages(alone)).toEqual([[], [], []])
    expect(alone.analysis.rounds[1].stitches[0].color).toBe('#c0392b')
    const mixed = analyzeStep([row('1', '6ms'), row('2', 'Couleur : vert foncé\n6aug\n# bien serrer')])
    expect(messages(mixed)).toEqual([[], []])
    expect(mixed.analysis.rounds[1].stitches[0].color).toBe('#2c5e3b')
  })

  it('une note ou une couleur seule ne décale pas les numéros', () => {
    expect(messages(analyzeStep([row('1', '6ms'), row('2', '# rembourrer'), row('3', '6aug')]))).toEqual([[], [], []])
    expect(messages(analyzeStep([row('1', '6ms'), row('2', '[rouge]'), row('3', '6aug')]))).toEqual([[], [], []])
  })

  it('un rang sur plusieurs lignes, quels que soient les espaces', () => {
    for (const value of ['6 ms dans un \ncercle magique', '6 ms dans un\n  cercle magique', '6 ms dans un cercle\r\nmagique', '6 mailles\n# x\nserrées']) {
      expect(analyzeStep([row('1', value)]).rows[0]).toEqual({ total: 6, messages: [] })
    }
  })

  it('un # dans un rang ne le fait pas disparaître sans le dire', () => {
    expect(analyzeStep([row('1', '6ms'), row('note', '# rembourrer')]).rows[1].messages).toEqual([])
  })
})
