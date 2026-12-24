import { lazy } from 'react'

export const LazyAssemblyDialog = lazy(() =>
  import('../../crochet3d/ui/AssemblyDialog').then((m) => ({ default: m.AssemblyDialog })),
)

export const LazyWholeViewer = lazy(() =>
  import('../../crochet3d/viewer/WholeViewer').then((m) => ({ default: m.WholeViewer })),
)
