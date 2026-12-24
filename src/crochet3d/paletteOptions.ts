import { COLORS } from './core/colors'
import { colorCommand, colorTokens, matchColors, type ColorCommand } from './core/palette'
import { fold } from './core/text'

export interface PaletteOption {
  label: string
  /** null : ouvrir le sélecteur de couleur libre. */
  hex: string | null
}

export const OTHER_COLOR = 'Autre couleur…'

export function paletteOptions(query: string, used: { name: string; hex: string }[]): PaletteOption[] {
  const key = fold(query).trim()
  const names = matchColors(query)
  const first = used.filter((c) => (c.name in COLORS ? names.includes(c.name) : !key))
  const options: PaletteOption[] = [
    ...first.map((c) => ({ label: c.name, hex: c.hex })),
    ...names.filter((n) => !first.some((c) => c.name === n)).map((n) => ({ label: n, hex: COLORS[n] })),
  ]
  return options.length || fold(OTHER_COLOR).startsWith(key) ? [...options, { label: OTHER_COLOR, hex: null }] : []
}

/** La commande « / » tapée juste avant le curseur, dans un texte de plusieurs lignes. */
export function commandIn(text: string, caret: number): ColorCommand | null {
  const start = text.lastIndexOf('\n', caret - 1) + 1
  const end = text.indexOf('\n', caret)
  const command = colorCommand(text.slice(start, end < 0 ? undefined : end), caret - start)
  // « / » suivi d'un espace est de la ponctuation, pas une commande.
  if (!command || command.query.startsWith(' ')) return null
  return { ...command, from: command.from + start, to: command.to + start }
}

export interface WrittenColor {
  name: string
  hex: string
  from: number
  to: number
  bracketed: boolean
}

/** Les couleurs écrites dans un texte de plusieurs lignes, dans l'ordre. */
export function writtenColors(text: string): WrittenColor[] {
  let start = 0
  return text.split('\n').flatMap((line) => {
    const offset = start
    start += line.length + 1
    return colorTokens(line).map(({ from, to, nameFrom, hex, bracketed }) => ({
      name: line.slice(nameFrom, bracketed ? to - 1 : to).trim(),
      hex,
      from: from + offset,
      to: to + offset,
      bracketed,
    }))
  })
}
