import { Canvas } from '@react-three/fiber'
import type { ReactNode } from 'react'

export const FOV = 32

export function Stage({ children, onMiss }: { children: ReactNode; onMiss?: () => void }) {
  return (
    <Canvas flat frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, position: [8, 8, 18] }} onPointerMissed={onMiss}>
      <hemisphereLight args={['#ffffff', '#a79fbd', 1.75]} />
      <directionalLight position={[6, 10, 8]} intensity={1.9} />
      <directionalLight position={[-6, 3, -9]} intensity={1.1} />
      {children}
    </Canvas>
  )
}
