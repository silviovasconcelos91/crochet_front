import { lazy, type ComponentType } from 'react'

const failed = new Set<() => void>()

/** À appeler avant un nouvel essai : React.lazy garderait sinon l'échec jusqu'au rechargement de la page. */
export function forgetFailedLoads(): void {
  failed.forEach((reset) => reset())
  failed.clear()
}

export function retryLazy<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const create = () =>
    lazy(async () => {
      try {
        return { default: await load() }
      } catch (error) {
        failed.add(() => {
          Current = create()
        })
        throw error
      }
    })
  let Current: ComponentType<P> = create()
  return function RetryLazy(props: P) {
    return <Current {...props} />
  }
}
