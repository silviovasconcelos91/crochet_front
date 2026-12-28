import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { MOUSE, PerspectiveCamera, TOUCH, Vector3 } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Vec3 } from '../core/types'
import { FOV } from './Stage'

interface Props {
  center: Vec3
  /** 0 = nothing to show yet. */
  radius: number
  /** Changes whenever the camera must return to its starting view. */
  viewKey: string
  /** Keep the subject centered when it changes size. */
  follow: boolean
  /** Leaves vertical swipes and the plain wheel to the page. */
  scrollable?: boolean
  /** Leaves one finger and the left button to the selection. */
  selecting?: boolean
}

/** Orbits around the subject. When it grows, keeps the zoom chosen by the user. */
export function CameraRig({ center, radius, viewKey, follow, scrollable = false, selecting = false }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const domElement = useThree((s) => s.gl.domElement)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const set = useThree((s) => s.set)
  const fitted = useRef<number | null>(null)
  const lastWidth = useRef(0)
  const lastKey = useRef<string | null>(null)
  const [x, y, z] = center

  const controls = useMemo(() => new OrbitControls(camera), [camera])
  useEffect(() => {
    // Lets the assembly view pause rotation while a piece is dragged.
    set({ controls })
  }, [controls, set])
  useEffect(() => {
    // At the canvas, capture listeners run before those of the controls.
    const leaveToPage = (e: WheelEvent) => {
      if (scrollable && !e.ctrlKey) e.stopImmediatePropagation()
    }
    domElement.addEventListener('wheel', leaveToPage, { capture: true, passive: true })
    controls.connect(domElement)
    controls.enablePan = false
    controls.enableDamping = true
    const refresh = () => invalidate()
    controls.addEventListener('change', refresh)
    return () => {
      domElement.removeEventListener('wheel', leaveToPage, { capture: true })
      controls.removeEventListener('change', refresh)
      controls.dispose()
    }
  }, [controls, domElement, invalidate, scrollable])
  useEffect(() => {
    domElement.style.touchAction = scrollable && !selecting ? 'pan-y' : 'none'
    controls.mouseButtons = { LEFT: selecting ? null : MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: selecting ? MOUSE.ROTATE : MOUSE.PAN }
    controls.touches = { ONE: selecting ? null : TOUCH.ROTATE, TWO: selecting ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN }
  }, [controls, domElement, scrollable, selecting])

  useLayoutEffect(() => {
    if (!radius) return
    const vertical = (FOV * Math.PI) / 360
    const aspect = size.width / Math.max(1, size.height)
    const narrowest = Math.min(vertical, Math.atan(Math.tan(vertical) * aspect))
    const fit = radius / Math.sin(narrowest)

    const reset = fitted.current === null || lastKey.current !== viewKey
    if (!reset && !follow && size.width === lastWidth.current) return
    lastWidth.current = size.width
    const direction = reset
      ? new Vector3(0.45, 0.4, 1).normalize()
      : camera.position.clone().sub(controls.target).normalize()
    const zoom = reset ? 1 : camera.position.distanceTo(controls.target) / fitted.current!
    if (reset || follow) controls.target.set(x, y, z)
    camera.position.copy(controls.target).addScaledVector(direction, fit * zoom)
    controls.minDistance = fit * 0.15
    controls.maxDistance = fit * 4
    camera.near = fit / 100
    camera.far = fit * 10
    camera.updateProjectionMatrix()
    controls.update()
    fitted.current = fit
    lastKey.current = viewKey
    invalidate()
  }, [x, y, z, radius, follow, viewKey, size.width, size.height, camera, controls, invalidate])

  useFrame(() => {
    controls.update()
  })
  return null
}
