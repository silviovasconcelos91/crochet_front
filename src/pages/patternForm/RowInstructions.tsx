import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { TextArea } from '../../components/TextArea'
import { writeColor } from '../../crochet3d/core/palette'
import { commandIn, paletteOptions, writtenColors, type PaletteOption } from '../../crochet3d/paletteOptions'
import type { RowReport } from '../../crochet3d/steps'

interface RowInstructionsProps {
  /** « rang 2 de l’étape 1 » */
  where: string
  value: string
  field: UseFormRegisterReturn
  error?: string
  report?: RowReport
  /** Couleurs déjà dans la pièce, celle de départ en premier. */
  usedColors: { name: string; hex: string }[]
  onFocus: () => void
  /** Vrai tant que la palette est ouverte : le texte n'est pas encore un rang. */
  onChoosing: (choosing: boolean) => void
}

interface Target {
  from: number
  to: number
  bracketed: boolean
  query: string
  /** Teinte proposée d'abord par le sélecteur libre. */
  hex: string
}

/** Remplace une partie du texte comme si on l'avait tapée : le formulaire suit et Ctrl+Z marche. */
function typeOver(field: HTMLTextAreaElement, from: number, to: number, text: string) {
  field.focus()
  field.setSelectionRange(from, to)
  if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, text)) return
  field.setRangeText(text, from, to, 'end')
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

const Swatch = ({ hex }: { hex: string | null }) => (
  <span
    aria-hidden="true"
    className="grid size-5 shrink-0 place-items-center rounded ring-1 ring-black/20 ring-inset"
    style={hex ? { background: hex } : undefined}
  >
    {hex ? '' : '+'}
  </span>
)

export function RowInstructions({ where, value, field, error, report, usedColors, onFocus, onChoosing }: RowInstructionsProps) {
  const listId = useId()
  const reportId = useId()
  const input = useRef<HTMLTextAreaElement | null>(null)
  const free = useRef<HTMLInputElement>(null)
  const freeAt = useRef<{ from: number; written: string } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [selected, setSelected] = useState(0)

  const options = target ? paletteOptions(target.query, usedColors) : []
  const isOpen = options.length > 0
  const active = Math.min(selected, options.length - 1)
  const optionId = (i: number) => `${listId}-${i}`

  useEffect(() => {
    if (isOpen) list.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen])
  useEffect(() => {
    if (isOpen) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, active])

  // Un rang supprimé palette ouverte ne doit pas laisser l'étape en attente.
  useEffect(() => (isOpen ? () => onChoosing(false) : undefined), [isOpen, onChoosing])

  const retarget = (next: Target | null) => {
    setTarget(next)
    setSelected(0)
    onChoosing(next !== null && paletteOptions(next.query, usedColors).length > 0)
  }

  /** Après une frappe : la palette suit la commande sous le curseur. */
  const follow = (el: HTMLTextAreaElement) => {
    const command = commandIn(el.value, el.selectionStart)
    retarget(command && { ...command, hex: usedColors[0].hex })
  }

  const pick = (option: PaletteOption) => {
    const el = input.current
    if (!target || !el) return
    const { from, to, bracketed, hex } = target
    const lineEnd = el.value.indexOf('\n', to)
    const name = option.hex ? option.label : hex
    typeOver(el, from, to, writeColor(name, bracketed, el.value.slice(to, lineEnd < 0 ? undefined : lineEnd)))
    retarget(null)
    if (option.hex || !free.current) return
    freeAt.current = { from: from + (bracketed ? 1 : 0), written: hex }
    free.current.value = hex
    try {
      free.current.showPicker()
    } catch {
      free.current.click()
    }
  }

  const followFreeColor = (hex: string) => {
    const el = input.current
    const at = freeAt.current
    // Le texte a pu bouger depuis l'ouverture du sélecteur.
    if (!el || !at || el.value.slice(at.from, at.from + at.written.length) !== at.written) return
    // Sans prendre le focus : cela fermerait le sélecteur.
    el.setRangeText(hex, at.from, at.from + at.written.length, 'preserve')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    freeAt.current = { from: at.from, written: hex }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isOpen || event.nativeEvent.isComposing) return
    const { key } = event
    if (key === 'ArrowDown') setSelected((active + 1) % options.length)
    else if (key === 'ArrowUp') setSelected((active - 1 + options.length) % options.length)
    else if (key === 'Tab' && !target?.query) return retarget(null)
    else if (key === 'Enter' || key === 'Tab') pick(options[active])
    else if (key === 'Escape') retarget(null)
    else return
    event.preventDefault()
  }

  const colors = writtenColors(value)
  const total = report?.total ?? null
  const messages = isOpen ? [] : (report?.messages ?? [])
  const hasReport = value.trim() !== '' && (total !== null || messages.length > 0)

  return (
    <div className="relative flex min-w-0 flex-1 flex-col gap-1">
      <TextArea
        label={`Instructions du ${where}`}
        hideLabel
        rows={1}
        placeholder="ex : 6ms dans un cercle magique (6)"
        error={error}
        describedBy={hasReport && !error ? reportId : undefined}
        aria-autocomplete="list"
        aria-controls={isOpen ? listId : undefined}
        aria-activedescendant={isOpen ? optionId(active) : undefined}
        {...field}
        ref={(el) => {
          input.current = el
          field.ref(el)
        }}
        onFocus={onFocus}
        onChange={(event) => {
          void field.onChange(event)
          if (document.activeElement === event.target) follow(event.target)
        }}
        onKeyDown={onKeyDown}
        onClick={() => target && retarget(null)}
        onBlur={(event) => {
          void field.onBlur(event)
          if (target) retarget(null)
        }}
      />
      {(hasReport || colors.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-2 px-1 text-sm text-stone-600">
          {hasReport && (
            <div id={reportId}>
              {total !== null && `${total} maille${total > 1 ? 's' : ''}`}
              {messages.map((m) => (
                <p key={m.message} className="text-amber-800">
                  {m.message}
                </p>
              ))}
            </div>
          )}
          {colors.map((c) => (
            <button
              key={c.from}
              type="button"
              aria-label={`Changer la couleur ${c.name} du ${where}`}
              title="Changer cette couleur"
              className="flex min-h-9 items-center gap-1.5 rounded-lg px-1.5 hover:bg-stone-100"
              // Garde le focus, donc le clavier du téléphone, sur le champ.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                input.current?.focus()
                input.current?.setSelectionRange(c.to, c.to)
                retarget({ from: c.from, to: c.to, bracketed: c.bracketed, query: '', hex: c.hex })
              }}
            >
              <Swatch hex={c.hex} />
              {c.name}
            </button>
          ))}
        </div>
      )}
      {isOpen && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label="Couleurs"
          className="max-h-60 scroll-mt-20 scroll-mb-28 overflow-y-auto rounded-xl bg-white p-1 shadow-lg ring-1 ring-stone-300"
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, i) => (
            <li
              key={option.label}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(option)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 ${i === active ? 'bg-rose-100 text-rose-900' : 'hover:bg-stone-100'}`}
            >
              <Swatch hex={option.hex} />
              {option.label}
            </li>
          ))}
        </ul>
      )}
      <input
        ref={free}
        type="color"
        tabIndex={-1}
        aria-label={`Couleur libre du ${where}`}
        className="pointer-events-none absolute bottom-0 left-3 size-px opacity-0"
        onInput={(event) => followFreeColor(event.currentTarget.value)}
      />
    </div>
  )
}
