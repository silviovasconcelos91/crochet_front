import { COLORS, findColor } from './colors'
import { fold } from './text'

/** A color written in a line. Offsets are relative to the line. */
export interface ColorToken {
  from: number
  to: number
  nameFrom: number
  hex: string
  /** « [rouge] » in a round, as opposed to a « couleur : rouge » line. */
  bracketed: boolean
}

/** A « /ro » being typed, to be replaced by a color. */
export interface ColorCommand {
  from: number
  to: number
  query: string
  bracketed: boolean
}

const COLOR_LINE = /^ *couleur *:? */
const isNote = (line: string) => line.trimStart().startsWith('#')

export function colorTokens(line: string): ColorToken[] {
  if (isNote(line)) return []
  const text = fold(line)
  const header = COLOR_LINE.exec(text)
  if (header) {
    const from = header[0].length
    const name = line.slice(from).trim()
    const hex = findColor(name)
    return hex ? [{ from, to: from + name.length, nameFrom: from, hex, bracketed: false }] : []
  }
  return [...text.matchAll(/(\[ *)([a-z ]+|#[0-9a-f]{6}) *\]/g)].flatMap((m) => {
    const hex = findColor(m[2])
    if (!hex) return []
    return [{ from: m.index, to: m.index + m[0].length, nameFrom: m.index + m[1].length, hex, bracketed: true }]
  })
}

export const colorAt = (line: string, column: number): ColorToken | null =>
  colorTokens(line).find((t) => t.from <= column && column <= t.to) ?? null

export function colorCommand(line: string, column: number): ColorCommand | null {
  if (isNote(line)) return null
  const text = fold(line)
  const m = /(?:^|[ ,;:.([*\])])(\/)([a-z ]*)$/.exec(text.slice(0, column))
  if (!m) return null
  const slash = column - m[2].length - 1
  const query = line.slice(slash + 1, column)
  if (COLOR_LINE.test(text)) return { from: slash, to: column, query, bracketed: false }
  const open = /\[ *$/.exec(text.slice(0, slash))
  const close = open && /^ *\]/.exec(text.slice(column))
  return { from: open ? open.index : slash, to: column + (close ? close[0].length : 0), query, bracketed: true }
}

/** Names holding a word that starts with the query; those starting with it come first. */
export function matchColors(query: string): string[] {
  const key = fold(query).trim()
  const names = Object.keys(COLORS)
  const starts = names.filter((n) => fold(n).startsWith(key))
  return [...starts, ...names.filter((n) => !starts.includes(n) && fold(n).includes(` ${key}`))]
}

export const nameOf = (hex: string) => Object.keys(COLORS).find((n) => COLORS[n] === hex) ?? hex

/** Colors of a piece in order of appearance, its starting color first. */
export function usedColors(source: string, baseColor: string): { name: string; hex: string }[] {
  const written = source.split('\n').flatMap((line) => colorTokens(line).map((t) => t.hex))
  return [...new Set([baseColor.toLowerCase(), ...written])].map((hex) => ({ name: nameOf(hex), hex }))
}

export function writeColor(name: string, bracketed: boolean, after: string): string {
  if (!bracketed) return name
  return `[${name}]${/^[\s,;.)\]*]/.test(after) ? '' : ' '}`
}
