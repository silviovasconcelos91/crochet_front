import { useEffect, useRef, useState } from 'react'

interface NumberFieldProps {
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  label?: string
  /** Ne transmet la valeur qu'en quittant le champ : pour ce qui effacerait quelque chose en chemin. */
  onLeave?: boolean
}

/** Un nombre peut être à moitié tapé : seules les valeurs valides sont transmises. */
export function NumberField({ value, min, max, step, onChange, label, onLeave = false }: NumberFieldProps) {
  const [text, setText] = useState(String(value))
  const isValid = (t: string) =>
    t.trim() !== '' && Number(t) >= min && Number(t) <= max && (step !== 1 || Number.isInteger(Number(t)))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(String(value))
  }, [value])
  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={text}
      aria-label={label}
      aria-invalid={!isValid(text)}
      className="min-h-11 w-20 rounded-xl border border-stone-300 bg-white px-2 text-base focus:border-rose-500 focus:ring-2 focus:ring-rose-200 focus:outline-none aria-invalid:border-red-500"
      onFocus={() => {
        focused.current = true
      }}
      onChange={(e) => {
        setText(e.target.value)
        if (!onLeave && isValid(e.target.value)) onChange(Number(e.target.value))
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        // Dans un formulaire, Entrée l'enverrait.
        e.preventDefault()
        e.currentTarget.blur()
      }}
      onBlur={() => {
        focused.current = false
        if (onLeave && isValid(text) && Number(text) !== value) onChange(Number(text))
        else setText(String(value))
      }}
    />
  )
}
