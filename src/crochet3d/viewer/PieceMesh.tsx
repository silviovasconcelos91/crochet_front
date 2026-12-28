import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { Analysis } from '../core/analyze'
import { useStitchGesture, type StitchSelection } from './useStitchGesture'
import { edgeGeometry, liningGeometry, stitchGeometry } from './geometry'

const ERROR_COLOR = new Color('#ff8a1f')
const HIGHLIGHT_COLOR = '#00b4d8'
const LOW_DETAIL_ABOVE = 8000
/** Selected stitches are tinted; the second one is for yarn close to the first. */
const SELECTED_COLORS = [new Color('#00b4ff'), new Color('#ff2fd0')]

const distance = (a: Color, b: Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)

interface Props {
  analysis: Analysis
  baseColor: string
  activeLine?: number | null
  onPickLine?: (line: number) => void
  selected?: boolean
  /** Lets single stitches be selected. */
  select?: StitchSelection
}

type Gesture = ReturnType<typeof useStitchGesture>

function Stitches({ analysis, baseColor, onPickLine, selected = false, gesture }: Props & { gesture: Gesture }) {
  const mesh = useRef<InstancedMesh>(null)
  const invalidate = useThree((s) => s.invalidate)
  const { shown, handlers } = gesture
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
      if (shown?.has(i)) {
        const [tint, other] = SELECTED_COLORS
        color.lerp(distance(color, tint) < 0.6 ? other : tint, 0.75)
      }
      target.setColorAt(i, color)
    })
    if (target.instanceColor) target.instanceColor.needsUpdate = true
    invalidate()
  }, [shape, rounds, baseColor, geometry, invalidate, shown])

  const pick = onPickLine && ((e: ThreeEvent<MouseEvent>) => {
    // A drag that ends on a stitch is a rotation, not a click.
    if (e.instanceId === undefined || e.delta > 4) return
    e.stopPropagation()
    onPickLine(rounds[shape.stitches[e.instanceId].round].line)
  })

  return (
    <instancedMesh key={`${total}-${detailed}`} ref={mesh} args={[geometry, undefined, total]} onClick={pick} {...handlers}>
      <meshStandardMaterial roughness={0.85} emissive={selected ? '#0b7488' : '#000000'} />
    </instancedMesh>
  )
}

function Lining({ analysis, baseColor, gesture }: Pick<Props, 'analysis' | 'baseColor'> & { gesture: Gesture }) {
  const geometry = useMemo(
    () => liningGeometry(analysis.shape.profile, analysis.rounds.map((r) => r.stitches[0].color ?? baseColor)),
    [analysis, baseColor],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    // Between two stitches, it stops the pointer from reaching the far side.
    <mesh geometry={geometry} {...gesture.handlers}>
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
  const gesture = useStitchGesture(props.analysis, props.select)
  if (!props.analysis.shape.stitches.length) return null
  return (
    <>
      <Stitches {...props} gesture={gesture} />
      <Lining analysis={props.analysis} baseColor={props.baseColor} gesture={gesture} />
      {props.activeLine != null && <ActiveRounds analysis={props.analysis} activeLine={props.activeLine} />}
    </>
  )
}
