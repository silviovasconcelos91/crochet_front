import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PieceViewerProps } from '../crochet3d/viewer/PieceViewer'
import { db, progressAt, seedAccount, seedPattern } from '../test/db'
import { renderApp } from '../test/renderApp'

// jsdom n'a pas de WebGL : on vérifie ce que l'écran demande de dessiner.
vi.mock('../crochet3d/viewer/PieceViewer', () => ({
  PieceViewer: ({ analysis, activeLine, scrollable }: PieceViewerProps) => (
    <div data-testid="vue-3d" data-stitches={analysis.shape.stitches.length} data-line={activeLine ?? ''} data-scrollable={scrollable} />
  ),
}))

function setup(overrides: Parameters<typeof seedPattern>[1] = {}) {
  const account = seedAccount()
  const pattern = seedPattern(account.id, overrides)
  return renderApp(`/patterns/${pattern.id}`)
}
const open = async (user: ReturnType<typeof setup>['user']) => {
  await user.click(await screen.findByRole('button', { name: 'Voir en 3D' }))
  return screen.findByTestId('vue-3d')
}

describe('3D sur la page d’un pattern', () => {
  it('ne montre rien avant qu’on la demande, puis se referme', async () => {
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Lapin' })
    expect(screen.queryByTestId('vue-3d')).not.toBeInTheDocument()
    const view = await open(user)
    expect(view).toHaveAttribute('data-stitches', '18')
    expect(view).toHaveAttribute('data-line', '')
    expect(view).toHaveAttribute('data-scrollable', 'true')
    await user.click(screen.getByRole('button', { name: 'Masquer la 3D' }))
    expect(screen.queryByTestId('vue-3d')).not.toBeInTheDocument()
  })

  it('suit le rang en cours et change de pièce avec lui', async () => {
    const { user } = setup({ progress: progressAt(0, 1) })
    expect(await open(user)).toHaveAttribute('data-line', '2')
    await user.click(screen.getByRole('button', { name: /Rang suivant/ }))
    await waitFor(() => expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-stitches', '12'))
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-line', '1')
  })

  it('montre une autre étape sans toucher à l’avancement', async () => {
    const { user } = setup({ progress: progressAt(0, 1) })
    await open(user)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Étape affichée' }), 'Corps')
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-stitches', '12')
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-line', '')
    expect(db.patterns[0].progress).toMatchObject({ stepIndex: 0, rowIndex: 1 })
  })

  it('signale les rangs non dessinés, et une étape sans rang lisible', async () => {
    const { user } = setup({
      steps: [
        { title: 'Tête', rows: [{ number: '1', value: '6ms' }, { number: '2', value: 'broder' }] },
        { title: 'Finitions', rows: [{ number: '1', value: 'coudre les bras' }] },
      ],
    })
    await open(user)
    const region = screen.getByRole('region', { name: 'Aperçu 3D' })
    expect(within(region).getByText(/Rang non dessiné : 2/)).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Étape affichée' }), 'Finitions')
    expect(within(region).getByText('Rien à dessiner dans cette étape.')).toBeInTheDocument()
    expect(screen.queryByTestId('vue-3d')).not.toBeInTheDocument()
  })
})
