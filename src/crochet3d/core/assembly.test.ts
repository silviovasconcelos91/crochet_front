import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { analyze } from './analyze'
import { placementFromWorld, resolveAssembly, snapPlacement, type AssemblyInput } from './assembly'
import type { Vec3 } from './types'
import { FREE, mirrorPlacement, type Placement } from './placement'

const BALL = '6 ms\n6 aug\n(1 ms, 1 aug) x6\nR4-6 : 18 ms\n(1 ms, 1 dim) x6\n6 dim\nfermer'
const TUBE = '6 ms\n6 aug\nR3-12 : 12 ms'
const shapes = { ball: analyze(BALL, { stuffed: true }).shape, tube: analyze(TUBE, { stuffed: true }).shape }

const on = (parent: string, round: number, angle: number, extra: Partial<Placement> = {}): Placement => ({
  ...FREE,
  parent,
  round,
  angle,
  sink: 0,
  ...extra,
})
const at = (x: number, y: number, z: number): Placement => ({ ...FREE, position: [x, y, z] })
const input = (copies: [string, keyof typeof shapes, Placement, string?][], eyes: AssemblyInput['eyes'] = []): AssemblyInput => ({
  copies: copies.map(([id, shape, placement, mirrorOf]) => ({ id, shape: shapes[shape], placement, mirrorOf: mirrorOf ?? null })),
  eyes,
})
/** World position of a point given in the coordinates of one copy. */
const world = (a: ReturnType<typeof resolveAssembly>, id: string, p: Vec3) => {
  const c = a.copies.get(id)!
  return new Vector3(...p).applyQuaternion(c.quaternion).add(c.position)
}
const end = (shape: keyof typeof shapes): Vec3 => [0, shapes[shape].profile.at(-1)!.y, 0]
const close = (v: Vector3, x: number, y: number, z: number) => {
  expect(v.x).toBeCloseTo(x)
  expect(v.y).toBeCloseTo(y)
  expect(v.z).toBeCloseTo(z)
}

describe('placement', () => {
  test('libre : posé au point donné', () => {
    const a = resolveAssembly(input([['a', 'ball', at(3, 4, 5)]]))
    close(world(a, 'a', [0, shapes.ball.height / 2, 0]), 3, 4, 5)
  })
  test('jamais placées : rangées côte à côte, sur le sol', () => {
    const a = resolveAssembly(input([['a', 'ball', FREE], ['b', 'ball', FREE]]))
    expect(world(a, 'a', [0, 0, 0]).y).toBeCloseTo(0)
    expect(world(a, 'b', [0, 0, 0]).x - world(a, 'a', [0, 0, 0]).x).toBeGreaterThan(shapes.ball.width)
  })
  test('attachée : l’ouverture touche la surface, le reste sort de la pièce porteuse', () => {
    const a = resolveAssembly(input([['body', 'tube', at(0, 0, 0)], ['arm', 'tube', on('body', 7, 0)]]))
    const touch = world(a, 'arm', end('tube'))
    expect(touch.x).toBeCloseTo(12 / (2 * Math.PI), 1)
    expect(world(a, 'arm', [0, 0, 0]).x).toBeGreaterThan(10)
  })
  test('enfoncer rapproche de la pièce porteuse', () => {
    const x = (sink: number) => {
      const a = resolveAssembly(input([['body', 'tube', at(0, 0, 0)], ['arm', 'tube', on('body', 7, 0, { sink })]]))
      return world(a, 'arm', [0, 0, 0]).x
    }
    expect(x(0) - x(1)).toBeCloseTo(1, 1)
  })
  test('déplacer la pièce porteuse entraîne ce qui y est attaché', () => {
    const arm = (x: number) =>
      world(resolveAssembly(input([['body', 'tube', at(x, 0, 0)], ['arm', 'tube', on('body', 7, 1)]])), 'arm', [0, 0, 0])
    expect(arm(10).x - arm(0).x).toBeCloseTo(10)
  })
  test('posée au bout : reste au bout quand la pièce s’allonge', () => {
    const long = analyze(TUBE.replace('R3-12', 'R3-20'), { stuffed: true }).shape
    const copies = (body: typeof long) =>
      resolveAssembly({
        copies: [
          { id: 'body', shape: body, placement: at(0, 0, 0), mirrorOf: null },
          { id: 'head', shape: shapes.ball, placement: on('body', 0, 0, { fromEnd: true }), mirrorOf: null },
        ],
        eyes: [],
      })
    for (const body of [shapes.tube, long]) {
      expect(world(copies(body), 'head', end('ball')).y).toBeCloseTo(body.height / 2)
    }
  })
})

describe('miroir', () => {
  const placement = on('body', 7, 0.4, { rotation: [0.1, 0.2, 0.3, 0.927] })
  const a = resolveAssembly(
    input(
      [
        ['body', 'tube', at(0, 0, 0)],
        ['left', 'tube', placement],
        ['right', 'tube', FREE, 'left'],
        ['handL', 'ball', on('left', 2, 1)],
        ['handR', 'ball', FREE, 'handL'],
      ],
      [
        { id: 'e1', parent: 'body', round: 9, fromEnd: false, angle: 1, mirrorOf: null },
        { id: 'e2', parent: 'body', round: 0, fromEnd: false, angle: 0, mirrorOf: 'e1' },
      ],
    ),
  )
  test('le second exemplaire est le reflet gauche/droite', () => {
    const [l, r] = [world(a, 'left', [0, 0, 0]), world(a, 'right', [0, 0, 0])]
    close(r, -l.x, l.y, l.z)
  })
  test('une main sur un bras se reflète sur l’autre bras', () => {
    const [l, r] = [world(a, 'handL', [0, 0, 0]), world(a, 'handR', [0, 0, 0])]
    close(r, -l.x, l.y, l.z)
  })
  test('les yeux aussi', () => {
    const [l, r] = [a.eyes.get('e1')!.position, a.eyes.get('e2')!.position]
    close(r, -l.x, l.y, l.z)
  })
  test('refléter deux fois revient au départ', () => {
    const twice = mirrorPlacement(mirrorPlacement(placement))
    expect(Math.cos(twice.angle)).toBeCloseTo(Math.cos(0.4))
    expect(twice.rotation).toEqual(placement.rotation)
  })
})

describe('cas pièges', () => {
  test('rang disparu : posé au plus proche, avec un avertissement', () => {
    const a = resolveAssembly(input([['body', 'tube', at(0, 0, 0)], ['arm', 'tube', on('body', 40, 0)]]))
    expect(a.lost).toEqual(['arm'])
    expect(world(a, 'arm', end('tube')).y).toBeCloseTo(shapes.tube.height / 2, 1)
  })
  test('cycle, porteuse absente, miroir de rien : pas de blocage', () => {
    const a = resolveAssembly(
      input([
        ['a', 'ball', on('b', 2, 0)],
        ['b', 'ball', on('a', 2, 0)],
        ['c', 'ball', on('fantôme', 2, 0)],
        ['d', 'ball', FREE, 'fantôme'],
        ['e', 'ball', FREE, 'e'],
      ]),
    )
    expect(a.copies.size).toBe(5)
    for (const c of a.copies.values()) expect(c.position.toArray().every(Number.isFinite)).toBe(true)
  })
  test('pièce porteuse vide', () => {
    const empty = analyze('', { stuffed: true }).shape
    const a = resolveAssembly({
      copies: [
        { id: 'a', shape: empty, placement: FREE, mirrorOf: null },
        { id: 'b', shape: shapes.ball, placement: on('a', 3, 0), mirrorOf: null },
      ],
      eyes: [],
    })
    expect(a.copies.get('b')!.position.toArray().every(Number.isFinite)).toBe(true)
  })
})

describe('souris', () => {
  test('aimanter au point touché : l’ouverture vient à ce point', () => {
    const before = resolveAssembly(input([['body', 'tube', at(5, 0, 0)], ['arm', 'ball', FREE]]))
    const touched = world(before, 'body', [0, 6, 12 / (2 * Math.PI)])
    const placement = snapPlacement(before, 'body', touched, FREE)
    expect(placement).toMatchObject({ parent: 'body', fromEnd: false })
    const after = resolveAssembly(input([['body', 'tube', at(5, 0, 0)], ['arm', 'ball', { ...placement, sink: 0 }]]))
    expect(world(after, 'arm', end('ball')).distanceTo(touched)).toBeLessThan(0.3)
  })
  test('près du bout : accroché au bout', () => {
    const a = resolveAssembly(input([['body', 'tube', at(0, 0, 0)], ['head', 'ball', FREE]]))
    expect(snapPlacement(a, 'body', world(a, 'body', end('tube')), FREE)).toMatchObject({ fromEnd: true, round: 0 })
  })
  test('tourner : l’orientation demandée est obtenue, attachée ou non', () => {
    for (const placement of [on('body', 7, 0.4), at(1, 2, 3)]) {
      const copies = (p: Placement) => input([['body', 'tube', at(0, 0, 0)], ['arm', 'tube', p]])
      const a = resolveAssembly(copies(placement))
      const wanted = a.copies.get('arm')!.quaternion.clone().multiply(a.copies.get('body')!.quaternion).normalize()
      wanted.set(0.5, 0.5, 0.5, 0.5)
      const b = resolveAssembly(copies(placementFromWorld(a, placement, wanted)))
      expect(Math.abs(b.copies.get('arm')!.quaternion.dot(wanted))).toBeCloseTo(1)
    }
  })
})
