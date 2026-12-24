import { retryLazy } from './retryLazy'

export const LazyAssemblyDialog = retryLazy(() => import('../../crochet3d/ui/AssemblyDialog').then((m) => m.AssemblyDialog))

export const LazyWholeViewer = retryLazy(() => import('../../crochet3d/viewer/WholeViewer').then((m) => m.WholeViewer))
