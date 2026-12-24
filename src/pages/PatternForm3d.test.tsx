import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PieceViewerProps } from '../crochet3d/viewer/PieceViewer'
import { db, seedAccount, seedPattern } from '../test/db'
import { renderApp } from '../test/renderApp'

vi.mock('../crochet3d/viewer/PieceViewer', () => ({
  PieceViewer: ({ analysis, activeLine }: PieceViewerProps) => (
    <div data-testid="vue-3d" data-stitches={analysis.shape.stitches.length} data-line={activeLine ?? ''} />
  ),
}))

const field = (row: number, step = 1) =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: `Instructions du rang ${row} de l’étape ${step}` })

async function setup() {
  const account = seedAccount()
  const pattern = seedPattern(account.id)
  const app = renderApp(`/patterns/${pattern.id}/edit`)
  await screen.findByRole('heading', { name: 'Modifier le pattern' })
  return { pattern, ...app }
}

describe('aide à la saisie des rangs', () => {
  it('affiche le nombre de mailles et les remarques sans bloquer l’enregistrement', async () => {
    const { user } = await setup()
    expect(field(2)).toHaveAccessibleDescription('12 mailles')
    await user.clear(field(2))
    await user.type(field(2), 'broder les yeux')
    await waitFor(() => expect(field(2)).toHaveAccessibleDescription(/Mot inconnu : « broder »/))
    expect(field(2)).not.toHaveAttribute('aria-invalid', 'true')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(db.patterns[0].steps[0].rows[1].value).toBe('broder les yeux'))
  })

  it('« / » ouvre la palette, Entrée écrit la couleur, le formulaire est modifié', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    await user.type(field(2), '3 aug, /rou')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['rouge', '+Autre couleur…'])
    await user.keyboard('{Enter}3 aug')
    expect(field(2)).toHaveValue('3 aug, [rouge] 3 aug')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(db.patterns[0].steps[0].rows[1].value).toBe('3 aug, [rouge] 3 aug'))
  })

  it('flèches, clic et Échap', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    await user.type(field(2), '/ver')
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('vert clair')
    expect(field(2)).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { selected: true }).id)
    await user.click(screen.getByRole('option', { name: 'vert foncé' }))
    expect(field(2)).toHaveValue('[vert foncé] ')
    await user.type(field(2), '/')
    expect(screen.getByRole('listbox', { name: 'Couleurs' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(field(2)).toHaveValue('[vert foncé] /')
  })

  it('Tab quitte le champ après un simple « / »', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    await user.type(field(2), '6 ms, /')
    await user.tab()
    expect(field(2)).toHaveValue('6 ms, /')
    expect(field(2)).not.toHaveFocus()
  })

  it('supprimer le rang dont la palette est ouverte remet les comptes à jour', async () => {
    const { user } = await setup()
    await user.clear(field(1))
    await user.type(field(1), '/')
    // Sans perte de focus préalable, comme sur certains téléphones.
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le rang 1 de l’étape 1' }))
    await waitFor(() => expect(field(1)).toHaveValue('6aug (12)'))
    expect(field(1)).toHaveAccessibleDescription(/12 mailles/)
  })

  it('Entrée passe toujours à la ligne sans palette', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    await user.type(field(2), '3 aug,{Enter}3 aug')
    expect(field(2)).toHaveValue('3 aug,\n3 aug')
  })

  it('une pastille change la couleur déjà écrite', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    fireEvent.change(field(2), { target: { value: '[rouge] 3 aug, [bleu] 3 aug' } })
    await user.click(await screen.findByRole('button', { name: 'Changer la couleur bleu du rang 2 de l’étape 1' }))
    await user.click(screen.getByRole('option', { name: 'turquoise' }))
    expect(field(2)).toHaveValue('[rouge] 3 aug, [turquoise] 3 aug')
  })

  it('couleur libre', async () => {
    const { user } = await setup()
    await user.clear(field(2))
    await user.type(field(2), '/autre{Enter}')
    expect(field(2)).toHaveValue('[#ee9db6] ')
    fireEvent.input(screen.getByLabelText('Couleur libre du rang 2 de l’étape 1'), { target: { value: '#445566' } })
    expect(field(2)).toHaveValue('[#445566] ')
  })
})

describe('3D dans le formulaire', () => {
  it('suit la saisie, une seule étape à la fois', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'Voir l’étape 1 en 3D' }))
    expect(await screen.findByTestId('vue-3d')).toHaveAttribute('data-stitches', '18')
    await user.click(field(2))
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-line', '2')
    await user.clear(field(2))
    await user.type(field(2), '6 ms')
    await waitFor(() => expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-stitches', '12'))
    await user.type(field(2), ', /')
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-stitches', '12')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Voir l’étape 2 en 3D' }))
    await waitFor(() => expect(screen.getAllByTestId('vue-3d')).toHaveLength(1))
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-stitches', '12')
    await user.click(screen.getByRole('button', { name: 'Masquer la 3D de l’étape 2' }))
    expect(screen.queryByTestId('vue-3d')).not.toBeInTheDocument()
  })
})
