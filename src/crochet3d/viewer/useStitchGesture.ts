import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import type { Analysis } from '../core/analyze'
import { gesture, type Tool } from '../selection'

export interface StitchSelection {
  tool: Tool
  /** Indices in the shape. */
  selected: ReadonlySet<number>
  onChange: (selected: ReadonlySet<number>) => void
}

const LEFT = 0

/** The stitch under the pointer; between two stitches, the nearest one to the lining. */
function stitchAt({ shape }: Analysis, e: ThreeEvent<PointerEvent>): number {
  if (e.instanceId !== undefined) return e.instanceId
  const { x, y, z } = e.object.worldToLocal(e.point.clone())
  let best = 0
  let bestDistance = Infinity
  shape.stitches.forEach(({ position: [a, b, c] }, i) => {
    const d = (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2
    if (d < bestDistance) [best, bestDistance] = [i, d]
  })
  return best
}

/** Selects stitches with one finger or the left button. A second finger calls it off. */
export function useStitchGesture(analysis: Analysis, select?: StitchSelection) {
  const current = useRef<{ pointerId: number; from: number; to: number } | null>(null)
  const [preview, setPreview] = useState<ReadonlySet<number> | null>(null)
  const latest = useRef({ analysis, select })
  useEffect(() => {
    latest.current = { analysis, select }
  })

  const result = (from: number, to: number) =>
    select ? gesture(analysis.rounds, select.tool, select.selected, from, to) : null

  const isActive = select !== undefined
  useEffect(() => {
    if (!isActive) return
    const stop = () => {
      current.current = null
      setPreview(null)
    }
    const finish = (e: PointerEvent) => {
      const done = current.current
      if (!done || e.pointerId !== done.pointerId) return
      stop()
      const { analysis, select } = latest.current
      select?.onChange(gesture(analysis.rounds, select.tool, select.selected, done.from, done.to))
    }
    const other = (e: PointerEvent) => {
      if (current.current && e.pointerId !== current.current.pointerId) stop()
    }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('pointerdown', other, true)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('pointerdown', other, true)
      stop()
    }
  }, [isActive, analysis])

  const handlers = isActive && {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      // Not the first finger: the view is being turned.
      if (e.button !== LEFT || !e.nativeEvent.isPrimary) return
      const stitch = stitchAt(analysis, e)
      current.current = { pointerId: e.pointerId, from: stitch, to: stitch }
      setPreview(result(stitch, stitch))
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      const now = current.current
      if (!now || e.pointerId !== now.pointerId) return
      const stitch = stitchAt(analysis, e)
      if (stitch === now.to) return
      now.to = stitch
      setPreview(result(now.from, stitch))
    },
  }
  // oxlint-disable-next-line react/refs -- lues seulement pendant un geste
  return { shown: preview ?? select?.selected, handlers: handlers || undefined }
}
