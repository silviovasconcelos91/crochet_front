import { retryLazy } from './retryLazy'

/** three.js n'est téléchargé qu'à la première ouverture d'une vue 3D. */
export const LazyPieceViewer = retryLazy(() => import('../../crochet3d/viewer/PieceViewer').then((m) => m.PieceViewer))
