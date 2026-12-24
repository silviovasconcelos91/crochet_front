import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { Analysis } from '../core/analyze'
import { edgeGeometry, liningGeometry, stitchGeometry } from './geometry'

const ERROR_COLOR = new Color('#ff8a1f')
const HIGHLIGHT_COLOR = '#00b4d8'
const LOW_DETAIL_ABOVE = 8000

interface Props {
  analysis: Analysis
  baseColor: string
  activeLine?: number | null
  onPickLine?: (line: number) => void
  selected?: boolean
}

function Stitches({ analysis, baseColor, onPickLine, selected = false }: Props) {
  const mesh = useRef<InstancedMesh>(null)
  const invalidate = useThree((s) => s.invalidate)
  const { rounds, shape } = analysis
  const total = shape.stitches.length
  const detailed = total <= LOW_DETAIL_ABOVE
  const geometry = useMemo(() => stitchGeometry(detailed), [detailed])
  useEffect(() => () => geometry.dispose(), [geometry])

  useLayoutEffect(() => {
    const target = mesh.current
    if (!target) return
    const matrix = new Matrix4()
    const position = new Vector3()
    const rotation = new Quaternion()
    const [side, up, normal, scale] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
    shape.stitches.forEach((s, i) => {
      up.fromArray(s.up)
      normal.fromArray(s.normal)
      side.crossVectors(up, normal)
      rotation.setFromRotationMatrix(matrix.makeBasis(side, up, normal))
      const depth = Math.min(1, Math.max(0.5, Math.min(s.width, s.height)))
      target.setMatrixAt(i, matrix.compose(position.fromArray(s.position), rotation, scale.set(s.width, s.height, depth)))
    })
    target.instanceMatrix.needsUpdate = true
    // Picking and culling rely on these bounds.
    target.computeBoundingSphere()
    invalidate()
  }, [shape, geometry, invalidate])

  useLayoutEffect(() => {
    const target = mesh.current
    if (!target) return
    const color = new Color()
    shape.stitches.forEach((s, i) => {
      const round = rounds[s.round]
      color.set(s.color ?? baseColor)
      if (round.hasError) color.lerp(ERROR_COLOR, 0.4)
      target.setColorAt(i, color)
    })
    if (target.instanceColor) target.instanceColor.needsUpdate = true
    invalidate()
  }, [shape, rounds, baseColor, geometry, invalidate])

  const pick = onPickLine && ((e: ThreeEvent<MouseEvent>) => {
    // A drag that ends on a stitch is a rotation, not a click.
    if (e.instanceId === undefined || e.delta > 4) return
    e.stopPropagation()
    onPickLine(rounds[shape.stitches[e.instanceId].round].line)
  })

  return (
    <instancedMesh key={`${total}-${detailed}`} ref={mesh} args={[geometry, undefined, total]} onClick={pick}>
      <meshStandardMaterial roughness={0.85} emissive={selected ? '#0b7488' : '#000000'} />
    </instancedMesh>
  )
}

function Lining({ analysis, baseColor }: Pick<Props, 'analysis' | 'baseColor'>) {
  const geometry = useMemo(
    () => liningGeometry(analysis.shape.profile, analysis.rounds.map((r) => r.stitches[0].color ?? baseColor)),
    [analysis, baseColor],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={1} />
    </mesh>
  )
}

/** Frames the rounds of the active line, leaving their colors visible. */
function ActiveRounds({ analysis, activeLine }: { analysis: Analysis; activeLine: number }) {
  const { rounds, shape } = analysis
  const edges = useMemo(() => {
    const first = rounds.findIndex((r) => r.line === activeLine)
    if (first < 0) return []
    const last = first + rounds.filter((r) => r.line === activeLine).length - 1
    return [first, last + 1].flatMap((i) => edgeGeometry(shape.profile, i) ?? [])
  }, [rounds, shape, activeLine])
  useEffect(() => () => edges.forEach((g) => g.dispose()), [edges])
  return edges.map((geometry, i) => (
    <mesh key={i} geometry={geometry} raycast={() => null}>
      <meshBasicMaterial color={HIGHLIGHT_COLOR} />
    </mesh>
  ))
}

/** One crocheted piece, in its own coordinates. */
export function PieceMesh(props: Props) {
  if (!props.analysis.shape.stitches.length) return null
  return (
    <>
      <Stitches {...props} />
      <Lining analysis={props.analysis} baseColor={props.baseColor} />
      {props.activeLine != null && <ActiveRounds analysis={props.analysis} activeLine={props.activeLine} />}
    </>
  )
}
