import { useCallback, useRef } from 'react'
import { analyze, type Analysis } from '../core/analyze'
import type { Piece } from '../project/project'

const CACHE_SIZE = 40

/** Garde l'analyse tant qu'une pièce ne change pas : déplacer un exemplaire ne la refait pas. */
export function useAnalyses(): (piece: Pick<Piece, 'source' | 'stuffed' | 'flattened' | 'pinched'>) => Analysis {
  const cache = useRef(new Map<string, Analysis>())
  return useCallback(({ source, stuffed, flattened, pinched }) => {
    const key = `${+stuffed}${+flattened}${+pinched}${source}`
    const analysis = cache.current.get(key) ?? analyze(source, { stuffed, flattened, pinched })
    // Dernier utilisé en dernier ; le plus ancien part en premier.
    cache.current.delete(key)
    cache.current.set(key, analysis)
    if (cache.current.size > CACHE_SIZE) cache.current.delete(cache.current.keys().next().value!)
    return analysis
  }, [])
}
