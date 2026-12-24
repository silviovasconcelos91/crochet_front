import { useMemo } from 'react'
import { analyze } from '../core/analyze'
import { resolveAssembly } from '../core/assembly'
import { allCopies } from '../project/operations'
import type { Project } from '../project/project'
import { AssemblyViewer } from './AssemblyViewer'

const nothing = () => {}

/** Tout l'ouvrage, en lecture seule, à l'intérieur d'une page. */
export function WholeViewer({ project }: { project: Project }) {
  const { copies, assembly } = useMemo(() => {
    const pieces = new Map(project.pieces.map((p) => [p.id, { analysis: analyze(p.source, p), color: p.color }]))
    const all = allCopies(project).map((copy) => {
      const piece = pieces.get(copy.pieceId)!
      return { ...copy, ...piece, shape: piece.analysis.shape }
    })
    return { copies: all, assembly: resolveAssembly({ copies: all, eyes: project.eyes }) }
  }, [project])
  return (
    <AssemblyViewer
      assembly={assembly}
      copies={copies}
      eyes={project.eyes}
      stitchWidthMm={project.stitchWidthMm}
      selectedId={null}
      mode="move"
      viewKey=""
      readOnly
      scrollable
      onSelect={nothing}
      onPlace={nothing}
      onPlaceEye={nothing}
      onDragStart={nothing}
      onDragCancel={nothing}
      blockedFor={() => new Set()}
    />
  )
}
