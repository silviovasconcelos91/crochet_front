import { lazy } from 'react'

/** three.js n'est téléchargé qu'à la première ouverture d'une vue 3D. */
export const LazyPieceViewer = lazy(() =>
  import('../../crochet3d/viewer/PieceViewer').then((m) => ({ default: m.PieceViewer })),
)
