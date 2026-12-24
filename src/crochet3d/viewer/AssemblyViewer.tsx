import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Mesh, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Analysis } from '../core/analyze'
import { assemblyBounds, anchorPoint, centerOf, detach, placementFromWorld, snapAnchor, snapPlacement, type Assembly } from '../core/assembly'
import type { NamedCopy } from '../project/operations'
import { CameraRig } from './CameraRig'
import { skinGeometry } from './geometry'
import { PieceMesh } from './PieceMesh'
import { Stage } from './Stage'
import { effectiveAnchor, effectivePlacement, FREE, type Anchor, type Placement } from '../core/placement'
import type { Eye } from '../project/project'

export type DragMode = 'move' | 'turn'

export interface AssemblyViewerProps {
  assembly: Assembly
  copies: (NamedCopy & { analysis: Analysis; color: string })[]
  eyes: Eye[]
  stitchWidthMm: number
  selectedId: string | null
  mode: DragMode
  viewKey: string
  onSelect: (id: string | null) => void
  onPlace: (id: string, placement: Placement) => void
  onPlaceEye: (id: string, anchor: Anchor) => void
  onDragStart: () => void
  /** Puts everything back as it was at `onDragStart`. */
  onDragCancel: () => void
  /** Copies the dragged one must not be attached to. */
  blockedFor: (id: string) => Set<string>
  /** Only looked at: nothing can be grabbed. */
  readOnly?: boolean
  /** Inside a page: see CameraRig. */
  scrollable?: boolean
}

const CLICK_TOLERANCE_PX = 4
const TURN_SPEED = 0.01
/** How far off its parent, in stitch widths, an attached piece must be pulled to come loose. */
const PULL_OFF = 3
/** A surface point this close to the one looked for is the same spot. */
const SAME_SPOT = 1.5

function Skin({ analysis, id, register, onGrab }: {
  analysis: Analysis
  id: string
  register: (id: string, mesh: Mesh | null) => void
  onGrab: (e: ThreeEvent<PointerEvent>) => void
}) {
  const geometry = useMemo(() => skinGeometry(analysis.shape.profile), [analysis])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh ref={(mesh) => register(id, mesh)} geometry={geometry} onPointerDown={onGrab}>
      <meshBasicMaterial colorWrite={false} depthWrite={false} side={2} />
    </mesh>
  )
}

function Scene(props: AssemblyViewerProps) {
  const { assembly, copies, eyes, stitchWidthMm, selectedId } = props
  const camera = useThree((s) => s.camera)
  const domElement = useThree((s) => s.gl.domElement)
  const controls = useThree((s) => s.controls) as OrbitControls | null
  const invalidate = useThree((s) => s.invalidate)
  const latest = useRef(props)
  const skins = useRef(new Map<string, Mesh>())
  const stopDrag = useRef<(() => void) | null>(null)
  useEffect(() => {
    latest.current = props
    invalidate()
  })
  useEffect(() => () => stopDrag.current?.(), [])

  const register = (id: string, mesh: Mesh | null) => {
    if (mesh) skins.current.set(id, mesh)
    else skins.current.delete(id)
  }

  const grab = (id: string, isEye: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || stopDrag.current) return
    e.stopPropagation()
    latest.current.onSelect(id)
    if (controls) controls.enabled = false

    const { pointerId, clientX: startX, clientY: startY } = e
    const { assembly: start, copies: startCopies, eyes: startEyes } = latest.current
    const startEye = startEyes.find((eye) => eye.id === id)
    const startPlacement = isEye ? FREE : effectivePlacement(startCopies, id)
    const startCopy = start.copies.get(id)
    const startAnchor: Anchor | null = startEye
      ? effectiveAnchor(startEyes, startEye)
      : startPlacement.parent
        ? { ...startPlacement, parent: startPlacement.parent }
        : null
    const blocked = isEye ? new Set<string>() : latest.current.blockedFor(id)
    const grabbed = e.point.clone()
    const offset = startCopy ? centerOf(startCopy).sub(grabbed) : new Vector3()
    const plane = new Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()), grabbed)
    const raycaster = new Raycaster()
    const box = domElement.getBoundingClientRect()
    const aim = (x: number, y: number) => {
      raycaster.setFromCamera(new Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera)
      return raycaster.ray
    }
    const hits = () => {
      const targets = [...skins.current].filter(([target]) => !blocked.has(target))
      const names = new Map<unknown, string>(targets.map(([name, mesh]) => [mesh, name]))
      return raycaster
        .intersectObjects(targets.map(([, mesh]) => mesh), false)
        .map((hit) => ({ parent: names.get(hit.object)!, point: hit.point }))
    }

    // An attached piece slides by its attachment point, not by where it was grabbed.
    let contact = startAnchor && anchorPoint(start, startAnchor)
    let parent = startAnchor?.parent ?? null
    let [aimX, aimY] = [startX, startY]
    /** The attachment is behind something: keep to the same parent while sliding. */
    let isHidden = false
    if (contact) {
      const screen = contact.clone().project(camera)
      aimX = box.left + ((screen.x + 1) / 2) * box.width
      aimY = box.top + ((1 - screen.y) / 2) * box.height
      aim(aimX, aimY)
      const first = hits()[0]
      isHidden = first !== undefined && (first.parent !== parent || first.point.distanceTo(contact) > SAME_SPOT)
    }

    const findSpot = (): { parent: string; point: Vector3 } | null => {
      const all = hits()
      const own = contact && all.filter((h) => h.parent === parent)
      if (contact && own?.length && (isHidden || own[0] === all[0])) {
        const from = contact
        return own.reduce((best, h) => (h.point.distanceTo(from) < best.point.distanceTo(from) ? h : best))
      }
      if (all.length && !(isHidden && contact && parent)) return all[0]
      if (contact && parent) {
        // Just past the edge of its parent: slide along the edge instead of coming loose.
        const near = raycaster.ray.closestPointToPoint(contact, new Vector3())
        const edge = anchorPoint(latest.current.assembly, snapAnchor(latest.current.assembly, parent, near))
        if (edge && (isEye || edge.distanceTo(near) < PULL_OFF)) return { parent, point: edge }
      }
      return all[0] ?? null
    }

    let moved = false
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      const dx = event.clientX - startX
      const dy = event.clientY - startY
      if (!moved) {
        if (Math.hypot(dx, dy) < CLICK_TOLERANCE_PX) return
        moved = true
        latest.current.onDragStart()
      }
      const { mode, assembly: current, onPlace, onPlaceEye } = latest.current

      if (mode === 'turn' && !isEye) {
        if (!startCopy) return
        const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
        const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
        const wanted = new Quaternion()
          .setFromAxisAngle(up, dx * TURN_SPEED)
          .multiply(new Quaternion().setFromAxisAngle(right, dy * TURN_SPEED))
          .multiply(startCopy.quaternion)
        const pinned = startPlacement.parent ? startPlacement : detach(start, id, startPlacement)
        onPlace(id, placementFromWorld(start, pinned, wanted))
        return
      }

      aim(aimX + dx, aimY + dy)
      const spot = findSpot()
      if (spot && current.copies.has(spot.parent)) {
        if (spot.parent !== parent) isHidden = false
        contact = spot.point
        parent = spot.parent
        if (isEye) onPlaceEye(id, snapAnchor(current, parent, contact))
        // `startPlacement`: crossing empty space must not lose the tilt it had.
        else onPlace(id, snapPlacement(current, parent, contact, startPlacement))
        return
      }
      if (isEye || !startCopy) return
      contact = null
      parent = null
      isHidden = false
      const point = aim(event.clientX, event.clientY).intersectPlane(plane, new Vector3())
      if (point) onPlace(id, { ...detach(start, id, startPlacement), position: point.add(offset).toArray() })
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('pointerdown', cancel, true)
      window.removeEventListener('keydown', onKey)
      if (controls) controls.enabled = true
      stopDrag.current = null
    }
    const stop = (event: PointerEvent) => {
      if (event.pointerId === pointerId) finish()
    }
    /** A second finger means the user wants to zoom, not to move this piece. */
    const cancel = () => {
      if (moved) latest.current.onDragCancel()
      finish()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('pointerdown', cancel, true)
    window.addEventListener('keydown', onKey)
    stopDrag.current = finish
  }

  return (
    <>
      {copies.map((copy) => {
        const placed = assembly.copies.get(copy.id)
        if (!placed || !copy.analysis.shape.stitches.length) return null
        return (
          <group key={copy.id} position={placed.position} quaternion={placed.quaternion}>
            <PieceMesh analysis={copy.analysis} baseColor={copy.color} selected={copy.id === selectedId} />
            {!props.readOnly && (
              <Skin id={copy.id} analysis={copy.analysis} register={register} onGrab={grab(copy.id, false)} />
            )}
          </group>
        )
      })}
      {eyes.map((eye) => {
        const placed = assembly.eyes.get(eye.id)
        if (!placed) return null
        const radius = eye.diameterMm / stitchWidthMm / 2
        return (
          <mesh
            key={eye.id}
            position={placed.position}
            quaternion={placed.quaternion}
            scale={[radius, radius * 0.75, radius]}
            onPointerDown={props.readOnly ? undefined : grab(eye.id, true)}
          >
            <sphereGeometry args={[1, 24, 16]} />
            <meshStandardMaterial
              color="#17141c"
              roughness={0.15}
              emissive={eye.id === selectedId ? '#0a7f94' : '#000000'}
            />
          </mesh>
        )
      })}
    </>
  )
}

export function AssemblyViewer(props: AssemblyViewerProps) {
  const box = useMemo(() => assemblyBounds(props.assembly), [props.assembly])
  const empty = box.isEmpty()
  const center = empty ? new Vector3() : box.getCenter(new Vector3())
  return (
    <Stage onMiss={() => props.onSelect(null)}>
      <CameraRig
        center={center.toArray()}
        radius={empty ? 0 : box.getSize(new Vector3()).length() / 2 + 1}
        viewKey={props.viewKey}
        // Pieces being dragged must not move the camera.
        follow={false}
        scrollable={props.scrollable}
      />
      <Scene {...props} />
    </Stage>
  )
}
