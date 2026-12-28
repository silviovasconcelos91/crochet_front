import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PieceViewerProps } from '../crochet3d/viewer/PieceViewer'
import { db, seedAccount, seedPattern } from '../test/db'
import { renderApp } from '../test/renderApp'

/** À la place de la 3D : un champ caché où l'on écrit les mailles à sélectionner. */
vi.mock('../crochet3d/viewer/PieceViewer', () => ({
  PieceViewer: ({ select }: PieceViewerProps) => (
    <div data-testid="vue-3d" data-tool={select?.tool ?? ''} data-selected={select ? [...select.selected].join() : ''}>
      {select && (
        <>
          <button type="button" onClick={() => select.onChange(new Set([6, 7]))}>deux mailles du rang 2</button>
          <button type="button" onClick={() => select.onChange(new Set([18]))}>une maille du rang 3</button>
        </>
      )}
    </div>
  ),
}))

const row = (number: string, value: string) => ({ number, value })
const field = (r: number) => screen.getByRole<HTMLTextAreaElement>('textbox', { name: `Instructions du rang ${r} de l’étape 1` })

async function setup() {
  const account = seedAccount()
  const pattern = seedPattern(account.id, {
    steps: [{ title: 'Tête', rows: [row('1', '6ms dans un cm (6)'), row('2', '6aug (12)'), row('3-5', '12ms (12)'), row('6', '12ms')] }],
  })
  const app = renderApp(`/patterns/${pattern.id}/edit`)
  await app.user.click(await screen.findByRole('button', { name: 'Voir l’étape 1 en 3D' }))
  await app.user.click(screen.getByRole('button', { name: 'Sélectionner' }))
  return app
}

describe('colorer depuis la 3D', () => {
  it('la vue tourne au départ, et les outils n’apparaissent qu’en sélection', async () => {
    const { user } = await setup()
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-tool', 'stitch')
    await user.click(screen.getByRole('button', { name: 'Zone' }))
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-tool', 'zone')
    await user.click(screen.getByRole('button', { name: 'Tourner' }))
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-tool', '')
    expect(screen.queryByRole('button', { name: 'Zone' })).not.toBeInTheDocument()
  })

  it('écrit la couleur dans le rang, l’annonce, et s’enregistre', async () => {
    const { user } = await setup()
    const colors = () => screen.getByRole('group', { name: 'Couleur des mailles choisies' })
    expect(within(colors()).getByRole('button', { name: 'rose' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'deux mailles du rang 2' }))
    expect(screen.getByText('2 mailles choisies')).toBeInTheDocument()
    await user.click(within(colors()).getByRole('button', { name: 'Autre…' }))
    await user.click(within(colors()).getByRole('button', { name: 'rouge' }))
    expect(field(2)).toHaveValue('[rouge] 1aug, [rose] 5aug (12)')
    expect(screen.getByText('Ligne modifiée : 2.')).toBeInTheDocument()
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-selected', '')
    // Elle fait maintenant partie des couleurs de la pièce.
    expect(within(colors()).getByRole('button', { name: 'rouge' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(db.patterns[0].steps[0].rows[1].value).toBe('[rouge] 1aug, [rose] 5aug (12)'))
  })

  it('annule plusieurs fois, mais jamais par-dessus une modification à la main', async () => {
    const { user } = await setup()
    const undo = () => screen.queryByRole('button', { name: 'Annuler la coloration' })
    expect(undo()).not.toBeInTheDocument()
    const paint = async (name: string) => {
      await user.click(screen.getByRole('button', { name: 'deux mailles du rang 2' }))
      if (!screen.queryByRole('button', { name })) await user.click(screen.getByRole('button', { name: 'Autre…' }))
      await user.click(screen.getByRole('button', { name }))
    }
    await paint('rouge')
    await paint('vert')
    expect(field(2)).toHaveValue('[vert] 1aug, [rose] 5aug (12)')
    await user.click(undo()!)
    expect(field(2)).toHaveValue('[rouge] 1aug, [rose] 5aug (12)')
    await user.click(undo()!)
    expect(field(2)).toHaveValue('6aug (12)')
    expect(undo()).not.toBeInTheDocument()
    await paint('rouge')
    await user.type(field(4), ' ')
    expect(undo()).not.toBeInTheDocument()
  })

  it('modifier le texte vide la sélection', async () => {
    const { user } = await setup()
    await user.click(screen.getByRole('button', { name: 'deux mailles du rang 2' }))
    await user.type(field(4), ' ')
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-selected', '')
  })

  it('ligne de plusieurs rangs : demande, sépare, et annuler rassemble', async () => {
    const { user } = await setup()
    const ask = async () => {
      await user.click(screen.getByRole('button', { name: 'une maille du rang 3' }))
      await user.click(screen.getByRole('button', { name: 'Autre…' }))
      await user.click(screen.getByRole('button', { name: 'rouge' }))
      return screen.getByRole('alertdialog', { name: 'La ligne 3-5 décrit plusieurs rangs' })
    }
    const question = await ask()
    expect(question).toHaveTextContent('l’avancement peut se décaler')
    await user.click(screen.getByRole('button', { name: 'Tourner' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sélectionner' }))
    await user.click(screen.getByRole('button', { name: 'rouge' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler' }))
    expect(field(3)).toHaveValue('12ms (12)')
    expect(screen.getByTestId('vue-3d')).toHaveAttribute('data-selected', '18')

    await user.click(screen.getByRole('button', { name: 'rouge' }))
    await user.click(screen.getByRole('button', { name: 'Séparer la ligne' }))
    expect(screen.getAllByRole('textbox', { name: /^Numéro du rang/ }).map((e) => (e as HTMLInputElement).value)).toEqual(['1', '2', '3', '4-5', '6'])
    expect(field(3)).toHaveValue('[rouge] 1ms, [rose] 11ms (12)')
    await user.click(screen.getByRole('button', { name: 'Annuler la coloration' }))
    expect(screen.getAllByRole('textbox', { name: /^Numéro du rang/ })).toHaveLength(4)

    await user.click(screen.getByRole('button', { name: 'une maille du rang 3' }))
    await user.click(screen.getByRole('button', { name: 'Autre…' }))
    await user.click(screen.getByRole('button', { name: 'rouge' }))
    await user.click(screen.getByRole('button', { name: 'Colorer tous ses rangs' }))
    expect(field(3)).toHaveValue('[rouge] 1ms, [rose] 11ms (12)')
  })
})
