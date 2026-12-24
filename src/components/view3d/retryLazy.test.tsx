import { screen, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { retryLazy } from './retryLazy'
import { View3dFrame } from './View3dFrame'

it('« Réessayer » relance un téléchargement qui avait échoué', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const load = vi.fn<() => Promise<() => string>>().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(() => 'vue')
  const View = retryLazy(load)
  render(
    <View3dFrame>
      <View />
    </View3dFrame>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByText('vue')).toBeInTheDocument()
  expect(load).toHaveBeenCalledTimes(2)
})
