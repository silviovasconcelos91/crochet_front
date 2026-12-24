import { Component, Suspense, type ReactNode } from 'react'
import { Spinner } from '../Spinner'

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <p role="status" className="grid h-full place-items-center px-6 text-center text-sm text-stone-700">
        La 3D n’a pas pu démarrer (connexion coupée, ou navigateur trop ancien). Le reste de l’appli marche.
      </p>
    )
  }
}

/** Cadre d'une vue 3D chargée à la demande : attente, puis vue ou message d'échec. */
export function View3dFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden bg-slate-200 ${className}`}>
      <Boundary>
        <Suspense
          fallback={
            <div role="status" aria-label="Chargement de la 3D" className="grid h-full place-items-center text-stone-600">
              <Spinner />
            </div>
          }
        >
          {children}
        </Suspense>
      </Boundary>
    </div>
  )
}
