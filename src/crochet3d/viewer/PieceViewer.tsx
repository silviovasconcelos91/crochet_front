import type { Analysis } from '../core/analyze'
import { CameraRig } from './CameraRig'
import { PieceMesh } from './PieceMesh'
import { Stage } from './Stage'

export interface PieceViewerProps {
  analysis: Analysis
  baseColor: string
  activeLine: number | null
  onPickLine?: (line: number) => void
  viewKey: string
  /** Inside a page: vertical swipes and the wheel keep scrolling it. */
  scrollable?: boolean
}

export function PieceViewer({ viewKey, scrollable = false, ...piece }: PieceViewerProps) {
  const { width, height } = piece.analysis.shape
  return (
    <Stage>
      <CameraRig
        center={[0, height / 2, 0]}
        radius={width || height ? Math.hypot(width, height) / 2 + 1 : 0}
        viewKey={viewKey}
        follow
        scrollable={scrollable}
      />
      <PieceMesh {...piece} />
    </Stage>
  )
}
