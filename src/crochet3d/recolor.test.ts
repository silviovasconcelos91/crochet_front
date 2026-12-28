import { describe, expect, it } from 'vitest'
import { recolor, type RangeChoice } from './recolor'
import { analyzeStep, DEFAULT_COLOR, type StepRow } from './steps'

const RED = '#c0392b'
const rowsOf = (...values: string[]): StepRow[] =>
  values.map((v, i) => {
    const [number, value] = v.includes('|') ? v.split('|') : [String(i + 1), v]
    return { number, value }
  })

/** Sélectionne des mailles par rang dessiné (à partir de 1) et position (à partir de 0). */
function pick(rows: StepRow[], round: number, stitches?: number[]): number[] {
  const { rounds } = analyzeStep(rows).analysis
  const start = rounds.slice(0, round - 1).reduce((n, r) => n + r.stitches.length, 0)
  return (stitches ?? rounds[round - 1].stitches.map((_, i) => i)).map((i) => start + i)
}

function paint(rows: StepRow[], picked: number[], hex = RED, choice?: RangeChoice): string[] {
  const result = recolor(rows, new Set(picked), hex, DEFAULT_COLOR, choice)
  if (result.kind !== 'done') throw new Error(JSON.stringify(result))
  return result.rows.map((r, i) => (r.number === String(i + 1) ? r.value : `${r.number}|${r.value}`))
}

describe('recolor', () => {
  it('coupe une répétition là où la couleur change', () => {
    const rows = rowsOf('6 ms dans un cm (6)', '6 aug (12)', '[1 ms, 1 aug] x6 (18)')
    expect(paint(rows, pick(rows, 3, [6, 7, 8]))[2]).toBe('[1 ms, 1 aug] x2, [rouge] 1 ms, 1 aug, [rose] [1 ms, 1 aug] x3 (18)')
  })

  it('garde la façon d’écrire : parenthèses, espaces, cercle magique', () => {
    const rows = rowsOf('6ms dans un cercle magique (6)', '6aug (12)', '(1ms, 1aug) x6 (18)')
    expect(paint(rows, pick(rows, 1, [2, 3]))[0]).toBe('2ms, [rouge] 2ms, [rose] 2ms dans un cercle magique (6)')
    expect(paint(rows, pick(rows, 3, [0, 1, 2]))[2]).toBe('[rouge] 1ms, 1aug, [rose] (1ms, 1aug) x5 (18)')
  })

  it('un cercle magique sans mailles écrites', () => {
    const rows = rowsOf('cercle magique (6)', '6 aug')
    expect(paint(rows, pick(rows, 1, [0, 1]))[0]).toBe('[rouge] 2 ms, [rose] 4 ms dans un cercle magique (6)')
    expect(paint(rows, pick(rows, 1))).toEqual(['[rouge] cercle magique (6)', '[rose] 6 aug'])
  })

  it('un rang entier : le rang d’après retrouve sa couleur, les autres ne bougent pas', () => {
    const rows = rowsOf('6 ms dans un cm', 'ms tout le tour', '6 aug', '12 ms')
    expect(paint(rows, pick(rows, 2))).toEqual(['6 ms dans un cm', '[rouge] ms tout le tour', '[rose] 6 aug', '12 ms'])
  })

  it('un rang illisible est sauté, sans être touché', () => {
    const rows = rowsOf('6 ms dans un cm', '6 ms', 'blabla 4', '6 ms')
    expect(paint(rows, pick(rows, 2))).toEqual(['6 ms dans un cm', '[rouge] 6 ms', 'blabla 4', '[rose] 6 ms'])
  })

  it('« tout le tour » coupé devient un compte', () => {
    const rows = rowsOf('6 ms dans un cm', 'aug tout le tour', '(1 ms, 1 aug) tout le tour')
    expect(paint(rows, pick(rows, 2, [0, 1]))[1]).toBe('[rouge] 1 aug, [rose] 5 aug')
    expect(paint(rows, pick(rows, 3, [0, 1, 2]))[2]).toBe('[rouge] 1 ms, 1 aug, [rose] (1 ms, 1 aug) x5')
  })

  it('un motif régulier reste une répétition', () => {
    const rows = rowsOf('6 ms dans un cm', '(1 ms, 1 aug) x3')
    expect(paint(rows, pick(rows, 2, [0, 3, 6]))[1]).toBe('([rouge] 1 ms, [rose] 1 aug) x3')
  })

  it('une demi-augmentation prend toute l’augmentation', () => {
    const rows = rowsOf('6 ms dans un cm', '6 aug')
    expect(paint(rows, pick(rows, 2, [3]))[1]).toBe('1 aug, [rouge] 1 aug, [rose] 4 aug')
  })

  it('repeindre comme avant recolle ce qui avait été coupé', () => {
    const rows = rowsOf('6 ms dans un cm', '6 aug', '[1 ms, 1 aug] x6 (18)', '18 ms')
    const once = paint(rows, [...pick(rows, 3, [6, 7, 8]), ...pick(rows, 4, [4, 5])])
    const again = rowsOf(...once)
    expect(paint(again, [...pick(again, 3), ...pick(again, 4)], DEFAULT_COLOR)).toEqual(rows.map((r) => r.value))
  })

  it('fermeture, notes, lignes et mots non coupés restent', () => {
    const rows = rowsOf('6 ms dans un cm', '3 mailles serrées, 3 ms, 1 mc dans la première maille (6)\n# bien serrer', '6 ms, fermer')
    expect(paint(rows, pick(rows, 2, [3, 4]))).toEqual([
      '6 ms dans un cm',
      '3 mailles serrées, [rouge] 2 ms, [rose] 1 ms, 1 mc dans la première maille (6)\n# bien serrer',
      '6 ms, fermer',
    ])
    expect(paint(rows, pick(rows, 3, [5]))[2]).toBe('5 ms, [rouge] 1 ms, fermer')
  })

  it('« couleur : bleu » et une couleur seule sur sa ligne', () => {
    const rows = rowsOf('6 ms dans un cm', 'couleur : bleu\n6 ms', '[vert]', '6 ms')
    expect(paint(rows, pick(rows, 2, [0]))).toEqual(['6 ms dans un cm', '[rouge] 1 ms, [bleu] 5 ms', '[vert]', '6 ms'])
    expect(paint(rows, pick(rows, 3, [0]))[3]).toBe('[rouge] 1 ms, [vert] 5 ms')
  })

  it('une couleur sans nom s’écrit par son code', () => {
    const rows = rowsOf('6 ms dans un cm')
    expect(paint(rows, [0], '#123456')[0]).toBe('[#123456] 1 ms, [rose] 5 ms dans un cm')
  })

  it('refuse plutôt que de perdre une note prise dans une répétition coupée', () => {
    const rows = rowsOf('6 ms dans un cm', '(1 ms,\n# attention\n1 aug) x3')
    expect(recolor(rows, new Set(pick(rows, 2, [0])), RED, DEFAULT_COLOR)).toMatchObject({ kind: 'refused', row: 1 })
  })
})

describe('ce qui ne se dessine pas n’est jamais perdu', () => {
  const second = (value: string, stitches: number[] | undefined, hex = RED) => {
    const rows = rowsOf('6 ms dans un cm', value)
    return paint(rows, pick(rows, 2, stitches), hex)[1]
  }

  it('note après une couleur', () => {
    expect(second('couleur : bleu\n# note importante\n6 ms', [0])).toBe('# note importante\n[rouge] 1 ms, [bleu] 5 ms')
    expect(second('[bleu]\n# note importante\n6 ms', undefined)).toBe('# note importante\n[rouge] 6 ms')
    expect(second('3 ms, [bleu]\n# a , b   c\n3 ms', [1])).toContain('# a , b   c')
  })

  it('mailles en l’air, cercle, fermeture et « fermer » dans un groupe', () => {
    expect(second('(1 br, 1 ml) x6', [0])).toBe('[rouge] 1 br, 1 ml, [rose] (1 br, 1 ml) x5')
    expect(second('[rouge] 1 br, 1 ml, [rose] (1 br, 1 ml) x5', undefined, DEFAULT_COLOR)).toBe('(1 br, 1 ml) x6')
    expect(second('(1 br, 1 ml) x3, [rouge] (1 br, 1 ml) x3', undefined, '#2f6db5')).toBe('[bleu] (1 br, 1 ml) x6')
    expect(second('(6 ms, fermer)', [0])).toBe('[rouge] 1 ms, [rose] 5 ms, fermer')
    expect(second('(6 ms, 1 mc dans la première maille)', [0])).toBe('[rouge] 1 ms, [rose] 5 ms, 1 mc dans la première maille')
    const ring = rowsOf('(6 ms dans un cercle magique) (6)')
    expect(paint(ring, [0, 1])[0]).toBe('[rouge] 2 ms, [rose] 4 ms dans un cercle magique (6)')
  })

  it('recoller ne perd ni note ni mots', () => {
    expect(second('(3 ms\n# note\n), [rouge] 3 ms', undefined, DEFAULT_COLOR)).toContain('# note')
    expect(second('3 ms dans les 3 mailles suivantes, [rouge] 3 ms', undefined, DEFAULT_COLOR)).toBe('3 ms dans les 3 mailles suivantes, 3 ms')
  })

  it('« 1 ml » avant la couleur du rang', () => {
    expect(second('1 ml, [rouge] 6 ms', [2], '#2f6db5')).toBe('1 ml, [rouge] 2 ms, [bleu] 1 ms, [rouge] 3 ms')
  })
})

describe('lignes de plusieurs rangs', () => {
  const rows = rowsOf('6 ms dans un cm', '2-5|6 ms (6)', '6|6 ms')
  it('sélection identique sur tous : pas de question', () => {
    const all = [2, 3, 4, 5].flatMap((r) => pick(rows, r, [2, 3]))
    expect(paint(rows, all)[1]).toBe('2-5|2 ms, [rouge] 2 ms, [rose] 2 ms (6)')
    expect(paint(rows, [2, 3, 4, 5].flatMap((r) => pick(rows, r)))).toEqual(['6 ms dans un cm', '2-5|[rouge] 6 ms (6)', '6|[rose] 6 ms'])
    // Le tour recommence dans la première couleur.
    expect(paint(rows, [2, 3, 4, 5].flatMap((r) => pick(rows, r, [0])))[1]).toBe('2-5|[rouge] 1 ms, [rose] 5 ms (6)')
    expect(paint(rows, [2, 3, 4, 5].flatMap((r) => pick(rows, r, [5])))[1]).toBe('2-5|[rose] 5 ms, [rouge] 1 ms (6)')
  })

  it('sélection partielle : demande, puis colore tout ou sépare', () => {
    const some = pick(rows, 3, [0, 1])
    expect(recolor(rows, new Set(some), RED, DEFAULT_COLOR)).toEqual({ kind: 'ranges', rows: [1], canSplit: true })
    expect(paint(rows, some, RED, 'all')[1]).toBe('2-5|[rouge] 2 ms, [rose] 4 ms (6)')
    expect(paint(rows, some, RED, 'split')).toEqual([
      '6 ms dans un cm', '6 ms (6)', '[rouge] 2 ms, [rose] 4 ms (6)', '4-5|6 ms (6)', '6|6 ms',
    ])
  })

  it('séparer garde les rangs qui ne se dessinent pas', () => {
    const shrinking = rowsOf('6 ms dans un cm', '6 aug', '3-8|dim tout le tour')
    expect(paint(shrinking, pick(shrinking, 3, [0]), RED, 'split').map((r) => r.split('|')[0]).at(-1)).toMatch(/-8$/)
  })

  it('le rang d’avant rend sa couleur à une ligne où elle change d’un rang à l’autre', () => {
    const carried = rowsOf('6 ms dans un cm', '6 aug', '3-5|6 ms, [bleu] 6 ms', '6|12 ms')
    expect(paint(carried, pick(carried, 2))).toEqual(['6 ms dans un cm', '[rouge] 6 aug [rose]', '3-5|6 ms, [bleu] 6 ms', '6|12 ms'])
    const counted = rowsOf('6 ms dans un cm (6)', '2-3|6 ms, [bleu]')
    expect(paint(counted, pick(counted, 1, [5]))).toEqual(['5 ms, [rouge] 1 ms dans un cm [rose] (6)', '2-3|6 ms, [bleu]'])
  })

  it('tous les rangs choisis : pas de question, même s’ils grandissent', () => {
    const growing = rowsOf('6 ms dans un cm', '2-3|aug tout le tour')
    expect(paint(growing, [2, 3].flatMap((r) => pick(growing, r)))[1]).toBe('2-3|[rouge] aug tout le tour')
  })

  it('garde le préfixe du numéro, et ne sépare pas une plage écrite dans les instructions', () => {
    const named = rowsOf('R1|6 ms dans un cm', 'R2 à 3|6 ms')
    expect(paint(named, pick(named, 3), RED, 'split')).toEqual(['R1|6 ms dans un cm', 'R2|6 ms', 'R3|[rouge] 6 ms'])
    const inside = rowsOf('6 ms dans un cm', '-|R2-3 : 6 ms')
    expect(recolor(inside, new Set(pick(inside, 3)), RED, DEFAULT_COLOR)).toMatchObject({ kind: 'ranges', canSplit: false })
    expect(paint(inside, pick(inside, 3), RED, 'all')[1]).toBe('-|R2-3 : [rouge] 6 ms')
  })
})

it.each([7, 11, 23, 42, 99])('au hasard (%i) : mêmes mailles, couleurs voulues, coloration après coloration', (firstSeed) => {
  let seed = firstSeed
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const shapes = [
    ['6 ms dans un cm (6)', '6 aug (12)', '(1 ms, 1 aug) x6 (18)', '4-6|18 ms', '7|[bleu] 6 ms, [rose] 6 ms, 6 ms', '8|(1 ms, 1 dim) x6 (12)', '9|dim tout le tour, fermer'],
    ['6 ms dans un\n  cm', '1 ml, [bleu] (1 br, 1 ml, 1 aug) x3, 1 mc dans la première maille', '3-5|9 ms, fermer', '# note\n(2 ms, 1 ml, 1 dim) x2, 1 ms\n# autre  note'],
    ['cercle magique (8)', 'aug tout le tour, 1 mc', '((1 ms) x3, 1 aug) x4', '20 br', '5-6|2 br dans la même maille, 2 br ensemble, (1 ms, 2 db) tout le tour'],
  ]
  let done = 0
  for (let run = 0; run < 50; run++) {
    let rows = rowsOf(...shapes[run % shapes.length])
    for (let turn = 0; turn < 3; turn++) {
      const before = analyzeStep(rows).analysis.rounds.flatMap((r) => r.stitches)
      const start = random(before.length)
      const picked = new Set(Array.from({ length: 1 + random(9) }, (_, i) => (start + i * (1 + (run % 3))) % before.length))
      const hex = [RED, '#2f6db5', DEFAULT_COLOR, '#abcdef'][random(4)]
      const result = recolor(rows, picked, hex, DEFAULT_COLOR, 'split')
      if (result.kind !== 'done') throw new Error(`${JSON.stringify(rows)} ${[...picked].join()} ${JSON.stringify(result)}`)
      const after = analyzeStep(result.rows).analysis.rounds.flatMap((r) => r.stitches)
      expect(after.map((s) => s.type + s.mode)).toEqual(before.map((s) => s.type + s.mode))
      after.forEach((s, i) => {
        const wanted = picked.has(i) ? hex : (before[i].color ?? DEFAULT_COLOR)
        // L'autre moitié d'une augmentation suit celle qui est choisie.
        if (s.mode !== 'aug' || picked.has(i)) expect(s.color ?? DEFAULT_COLOR).toBe(wanted)
      })
      const quiet = (r: StepRow[]) => r.flatMap((x) => x.value.match(/#.*|fermer/g) ?? []).join()
      expect(quiet(result.rows)).toContain('autre  note'.repeat(run % 3 === 1 ? 1 : 0))
      rows = result.rows
      done++
    }
  }
  expect(done).toBe(150)
})
