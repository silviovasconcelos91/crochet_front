import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FREE } from '../crochet3d/core/placement'
import { createSettings, readModel, writeModel, type Model3d } from '../crochet3d/project/project'
import type { AssemblyViewerProps } from '../crochet3d/viewer/AssemblyViewer'
import type { PieceViewerProps } from '../crochet3d/viewer/PieceViewer'
import { db, seedAccount, seedPattern } from '../test/db'
import { renderApp } from '../test/renderApp'

vi.mock('../crochet3d/viewer/PieceViewer', () => ({
  PieceViewer: ({ baseColor }: PieceViewerProps) => <div data-testid="vue-3d" data-color={baseColor} />,
}))
vi.mock('../crochet3d/viewer/AssemblyViewer', () => ({
  AssemblyViewer: ({ copies, eyes, readOnly }: AssemblyViewerProps) => (
    <div data-testid="ouvrage" data-copies={copies.length} data-eyes={eyes.length} data-readonly={readOnly} />
  ),
}))

/** Tête posée au bout du corps, bleue, avec deux yeux. */
function placed(): Model3d {
  const [head, body] = [createSettings(), createSettings()]
  head.color = '#2f6db5'
  head.copies[0].placement = { ...FREE, parent: body.copies[0].id, fromEnd: true }
  const eye = { parent: head.copies[0].id, round: 1, fromEnd: false, angle: 1, diameterMm: 8 }
  return { stitchWidthMm: 5, pieces: [head, body], eyes: [{ ...eye, id: 'o1', mirrorOf: null }, { ...eye, id: 'o2', mirrorOf: 'o1' }] }
}
const savedModel = () => readModel(db.patterns[0].model3d, db.patterns[0].steps.length)

function setup(path: '' | '/edit', overrides: Parameters<typeof seedPattern>[1] = {}) {
  const account = seedAccount()
  const pattern = seedPattern(account.id, overrides)
  return renderApp(`/patterns/${pattern.id}${path}`)
}
const save = async (user: ReturnType<typeof setup>['user']) => {
  await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await screen.findByRole('button', { name: 'Voir en 3D' })
}

describe('réglages d’une pièce', () => {
  it('sont enregistrés avec le pattern', async () => {
    const { user } = setup('/edit')
    await user.click(await screen.findByRole('button', { name: 'Voir l’étape 1 en 3D' }))
    const settings = screen.getByRole('group', { name: 'Réglages 3D de l’étape 1' })
    await user.click(within(settings).getByLabelText('Aplatie'))
    const times = within(settings).getByLabelText('Exemplaires')
    await user.clear(times)
    await user.type(times, '2{Enter}')
    await save(user)
    expect(savedModel().pieces[0]).toMatchObject({ flattened: true })
    expect(savedModel().pieces[0].copies).toHaveLength(2)
    expect(savedModel().pieces[1]).toMatchObject({ flattened: false })
  })

  it('rien de réglé : rien d’envoyé', async () => {
    const { user } = setup('/edit')
    await user.type(await screen.findByLabelText('Titre *'), ' 2')
    await save(user)
    expect(db.patterns[0].model3d).toBeNull()
  })

  it('un contenu d’une version plus récente est gardé tel quel', async () => {
    const { user } = setup('/edit', { model3d: '{"version":99}' })
    await user.type(await screen.findByLabelText('Titre *'), ' 2')
    await save(user)
    expect(db.patterns[0].model3d).toBe('{"version":99}')
  })

  it('suivent leur étape quand on la déplace ; supprimer un support libère ce qu’il portait', async () => {
    const { user } = setup('/edit', { model3d: writeModel(placed()) })
    await user.click(await screen.findByRole('button', { name: 'Descendre l’étape 1' }))
    await user.type(screen.getByLabelText('Titre *'), '!')
    await save(user)
    const moved = savedModel()
    expect(moved.pieces[1].color).toBe('#2f6db5')
    expect(moved.pieces[1].copies[0].placement.parent).toBe(moved.pieces[0].copies[0].id)
  })

  it('supprimer l’étape qui porte les autres les libère, et garde les yeux des autres', async () => {
    const { user } = setup('/edit', { model3d: writeModel(placed()) })
    await user.click(await screen.findByRole('button', { name: 'Supprimer l’étape 2' }))
    await save(user)
    expect(savedModel().pieces).toHaveLength(1)
    expect(savedModel().pieces[0].copies[0].placement.parent).toBeNull()
    expect(savedModel().eyes).toHaveLength(2)
  })
})

describe('assemblage', () => {
  it('se règle en plein écran, puis s’enregistre', async () => {
    const { user } = setup('/edit')
    await user.click(await screen.findByRole('button', { name: 'Assembler en 3D' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assemblage' })
    expect(await within(dialog).findByTestId('ouvrage')).toHaveAttribute('data-copies', '2')
    await user.click(within(dialog).getByRole('button', { name: 'Tête' }))
    await user.selectOptions(within(dialog).getByLabelText('Posée sur'), 'Corps')
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter des yeux' }))
    await user.click(within(dialog).getByRole('button', { name: 'Valider' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(db.patterns[0].model3d).toBeNull()
    await save(user)
    expect(savedModel().pieces[0].copies[0].placement.parent).toBe(savedModel().pieces[1].copies[0].id)
    expect(savedModel().eyes).toHaveLength(2)
  })

  it('annuler ne change rien, après confirmation', async () => {
    const { user } = setup('/edit')
    await user.click(await screen.findByRole('button', { name: 'Assembler en 3D' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assemblage' })
    await user.click(await within(dialog).findByRole('button', { name: 'Tête' }))
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter des yeux' }))
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    await user.click(await screen.findByRole('button', { name: 'Abandonner' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.type(screen.getByLabelText('Titre *'), '!')
    await save(user)
    expect(db.patterns[0].model3d).toBeNull()
  })
})

describe('sortie de l’assemblage', () => {
  async function assembling(change: boolean) {
    const account = seedAccount()
    const pattern = seedPattern(account.id)
    const app = renderApp(`/patterns/${pattern.id}`)
    await screen.findByRole('button', { name: 'Voir en 3D' })
    await act(() => app.router.navigate(`/patterns/${pattern.id}/edit`))
    await app.user.click(await screen.findByRole('button', { name: 'Assembler en 3D' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assemblage' })
    await app.user.click(await within(dialog).findByRole('button', { name: 'Tête' }))
    if (change) await app.user.click(within(dialog).getByRole('button', { name: 'Ajouter des yeux' }))
    await act(() => app.router.navigate(-1))
    return { ...app, edit: `/patterns/${pattern.id}/edit` }
  }

  it('Retour sans changement : ferme seulement l’assemblage', async () => {
    const { router, edit } = await assembling(false)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe(edit)
  })

  it('Retour après un changement : demande d’abord, et la question est utilisable', async () => {
    const { user, router, edit } = await assembling(true)
    const question = await screen.findByRole('alertdialog', { name: 'Abandonner l’assemblage ?' })
    expect(question.closest('[inert]')).toBeNull()
    expect(router.state.location.pathname).toBe(edit)
    await user.click(within(question).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('dialog', { name: 'Assemblage' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Œil n° 1' })).toBeInTheDocument()
  })

  it('rend le focus au bouton qui l’a ouvert', async () => {
    const { user } = setup('/edit')
    await user.click(await screen.findByRole('button', { name: 'Assembler en 3D' }))
    await user.click(await screen.findByRole('button', { name: 'Valider' }))
    expect(screen.getByRole('button', { name: 'Assembler en 3D' })).toHaveFocus()
  })
})

describe('page d’un pattern réglé', () => {
  it('montre la couleur de la pièce, et tout l’ouvrage en lecture seule', async () => {
    const { user } = setup('', { model3d: writeModel(placed()) })
    await user.click(await screen.findByRole('button', { name: 'Voir en 3D' }))
    expect(await screen.findByTestId('vue-3d')).toHaveAttribute('data-color', '#2f6db5')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Étape affichée' }), 'Tout l’ouvrage')
    const whole = await screen.findByTestId('ouvrage')
    expect(whole).toHaveAttribute('data-readonly', 'true')
    expect(whole).toHaveAttribute('data-eyes', '2')
  })

  it('pas d’ouvrage entier sans réglages', async () => {
    const { user } = setup('')
    await user.click(await screen.findByRole('button', { name: 'Voir en 3D' }))
    expect(screen.queryByRole('option', { name: 'Tout l’ouvrage' })).not.toBeInTheDocument()
  })
})
