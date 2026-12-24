import { Component, Suspense, type ReactNode } from 'react'
import { Button } from '../Button'
import { Spinner } from '../Spinner'
import { forgetFailedLoads } from './retryLazy'

/** Plein écran pendant le chargement de l'assemblage, avec une sortie s'il n'arrive pas. */
export class Assembly3dBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    // Rouvrir l'assemblage retentera le téléchargement.
    forgetFailedLoads()
  }
  override render() {
    const { children, onClose } = this.props
    const cover = (content: ReactNode) => (
      <div role="status" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-stone-50 px-6 text-center">
        {content}
        <Button variant="secondary" onClick={onClose}>
          Fermer
        </Button>
      </div>
    )
    if (this.state.failed) return cover(<p>L’assemblage n’a pas pu s’ouvrir. Tes rangs sont toujours dans le formulaire.</p>)
    return <Suspense fallback={cover(<Spinner />)}>{children}</Suspense>
  }
}
