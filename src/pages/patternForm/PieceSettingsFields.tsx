import type { ReactNode } from 'react'
import { MAX_COPIES, type PieceSettings } from '../../crochet3d/project/project'
import { NumberField } from '../../crochet3d/ui/NumberField'

interface PieceSettingsFieldsProps {
  step: number
  piece: PieceSettings
  onChange: (patch: Partial<PieceSettings>) => void
  onCopies: (count: number) => void
}

const Option = ({ children, title }: { children: ReactNode; title?: string }) => (
  <label className="flex min-h-11 items-center gap-2" title={title}>
    {children}
  </label>
)

export function PieceSettingsFields({ step, piece, onChange, onCopies }: PieceSettingsFieldsProps) {
  const toggle = (name: 'stuffed' | 'flattened' | 'pinched') => ({
    type: 'checkbox',
    className: 'size-5 accent-rose-600',
    checked: piece[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [name]: e.target.checked }),
  })
  return (
    <fieldset className="px-1 text-sm text-stone-700">
      <legend className="sr-only">Réglages 3D de l’étape {step}</legend>
      <div className="flex flex-wrap items-center gap-x-5">
        <Option>
          Couleur de départ
          <input
            type="color"
            value={piece.color}
            onChange={(e) => onChange({ color: e.target.value })}
            className="h-9 w-11 rounded-lg border border-stone-300 bg-white p-1"
          />
        </Option>
        <Option title={piece.flattened ? 'Sans effet sur une pièce aplatie.' : undefined}>
          <input {...toggle('stuffed')} disabled={piece.flattened} />
          Rembourrée
        </Option>
        <Option title="Pressée à plat, comme une oreille.">
          <input {...toggle('flattened')} />
          Aplatie
        </Option>
        <Option title="Le dernier rang est cousu à plat, comme le haut d’un bras.">
          <input {...toggle('pinched')} />
          Ouverture pincée
        </Option>
        <Option>
          Exemplaires
          <NumberField value={piece.copies.length} min={1} max={MAX_COPIES} step={1} onLeave onChange={onCopies} />
        </Option>
      </div>
    </fieldset>
  )
}
